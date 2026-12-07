// -----------------------------------------------------------------------------
// Entry point of the ListenBrainz external integration.
//
// ListenBrainz (MetaBrainz, open source) records what people listen to,
// whatever the player (Navidrome, Jellyfin, Plex, Spotify through a
// connector, Pano Scrobbler, Web Scrobbler…): one "listen" per track. This
// integration follows one or more profiles and brings their listening into
// Gladys:
//   - a device per profile (Discovery screen): listening or not, the current
//     or last track, today's and total listens (see device.js);
//   - scene triggers: listening started / stopped, a new track (filter on the
//     artist), a track loved (see tracker.js, events.js);
//   - scene actions: what is playing, the listening statistics, love / unlove
//     a track (see scene-actions.js);
//   - dashboard widgets: now playing, recent tracks, top charts (widgets.js).
//
// Reading needs nothing: ListenBrainz profiles are public. Loving a track
// needs the user token of the account (listenbrainz.org/settings), and only
// works on that account's own profile. ListenBrainz has no push API: the
// profiles are read on a loop (see watcher.js), every 30 seconds by default.
//
// Environment variables provided by the Gladys supervisor:
//   GLADYS_HOST_API_URL / GLADYS_INTEGRATION_TOKEN / GLADYS_INTEGRATION_SELECTOR
//   TZ (the time zone of Gladys: "today" for the daily counter)
// The SDK reads them automatically: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import {
  normalizeConfig,
  readLanguage,
  sameUser,
  INTERNAL_KEYS,
  AUTO_LANGUAGE,
} from './src/config.js';
import { createListenBrainzClient, buildUserAgent, ERROR_KINDS } from './src/listenbrainz-api.js';
import { createWatcher } from './src/watcher.js';
import {
  FEATURE_KEYS,
  buildDevice,
  buildStates,
  idsOf,
  nowPlayingFeatureIds,
  nowPlayingOf,
  usernameFromExternalId,
} from './src/device.js';
import { buildSceneEvent } from './src/events.js';
import { readStat, trackLabel } from './src/tracks.js';
import { imageUrlFromKey, imageKeyFromUrl } from './src/images.js';
import { createCoverCache } from './src/cover-cache.js';
import { t, all, LANGUAGES } from './src/i18n.js';
import {
  SCENE_ACTIONS,
  buildNowPlayingOutputs,
  buildStatsOutputs,
  loveTarget,
} from './src/scene-actions.js';
import {
  WIDGETS,
  WIDGET_ACTIONS,
  TOP_PERIODS,
  messageContent,
  readTopSettings,
  buildNowPlayingWidget,
  buildRecentTracksWidget,
  buildTopWidget,
} from './src/widgets.js';

const { name, version, homepage } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
);

const ACTIONS = { TEST_CONNECTION: 'test_connection' };
// A widget or a scene action reuses the last round while it is this fresh.
const SNAPSHOT_MAX_AGE_MS = 20000;

const gladys = new GladysIntegration();

let config = normalizeConfig();
// Language of the last widget request: the fallback of the texts Gladys does
// not ask for in a language, when the `language` setting is `auto`.
let language = 'en';
// Device external ids the user created (states are only published for them).
let createdDevices = new Set();
// Feature external ids of the created devices.
let createdFeatures = new Set();
// Last connection status sent, to send it again only when it changes.
let lastStatus = null;
// What validate-token said about the configured token:
// { token, valid: boolean|null (null = not checked: ListenBrainz unreachable), userName }.
let tokenState = { token: '', valid: null, userName: '' };

const listenbrainz = createListenBrainzClient({
  getUserAgent: () => buildUserAgent({ name, version, homepage }),
});

// Covers are slow to come from the Internet Archive: kept in memory and
// prefetched once a widget has been shown (see cover-cache.js).
const covers = createCoverCache({
  download: (key) => listenbrainz.fetchImage(imageUrlFromKey(key)),
  logger,
});
let widgetsShown = false;
// Artwork key of the now playing (SDK artworkKey) -> cover URL.
const artworkSources = new Map();

/**
 * @description Prefetch the covers of tracks or chart entries, once widgets are in use.
 * @param {Array<{ image: string|null }>} entries - The tracks or entries.
 */
function prefetchCovers(entries) {
  if (widgetsShown) {
    covers.prefetch(entries.map((entry) => imageKeyFromUrl(entry.image)));
  }
}

/**
 * @description Remember the language of a request, and store it when it changed.
 * @param {string} next - The language.
 * @example
 * rememberLanguage('fr');
 */
function rememberLanguage(next) {
  if (typeof next !== 'string' || !/^[a-z]{2}$/.test(next) || next === language) {
    return;
  }
  language = next;
  gladys
    .setConfig({ [INTERNAL_KEYS.language]: next })
    .catch((err) => logger.warn(`Unable to store the language: ${err.message}`));
}

/**
 * @description Language of the texts Gladys does not ask for in a language
 * (device names, scene summaries and outputs): the `language` setting, or the
 * language of the last widget request when it is `auto`.
 * @returns {string} The language.
 */
function textLanguage() {
  return config.language === AUTO_LANGUAGE ? language : config.language;
}

/**
 * @description Report the connection status, only when it changed.
 * @param {boolean} connected - Connected or not.
 * @param {object} message - The multi-language message.
 * @returns {Promise<void>}
 */
async function reportStatus(connected, message) {
  const signature = JSON.stringify([connected, message]);
  if (signature === lastStatus) {
    return;
  }
  lastStatus = signature;
  try {
    await gladys.setConnectionStatus(connected, message);
  } catch (err) {
    lastStatus = null;
    logger.error('Unable to report the connection status', err);
  }
}

/**
 * @description The user name of a valid token, '' otherwise.
 * @returns {string} The user name.
 */
function tokenUser() {
  return tokenState.valid === true && tokenState.token === config.userToken
    ? tokenState.userName
    : '';
}

/**
 * @description Check the configured token with ListenBrainz, once per token.
 * @param {object} [options] - Options.
 * @param {boolean} [options.force] - Check again even if already known.
 * @returns {Promise<void>}
 */
async function checkToken({ force = false } = {}) {
  if (!config.userToken) {
    tokenState = { token: '', valid: config.tokenMalformed ? false : null, userName: '' };
    return;
  }
  if (!force && tokenState.token === config.userToken && tokenState.valid !== null) {
    return;
  }
  try {
    const { valid, userName } = await listenbrainz.validateToken(config.userToken);
    tokenState = { token: config.userToken, valid, userName };
    if (!valid) {
      logger.warn('ListenBrainz refuses the user token');
    }
  } catch (err) {
    tokenState = {
      token: config.userToken,
      valid: err.kind === ERROR_KINDS.UNAUTHORIZED ? false : null,
      userName: '',
    };
    logger.warn(`Unable to check the ListenBrainz user token: ${err.message}`);
  }
}

/**
 * @description The status of a working connection, according to the token.
 * @returns {{ connected: boolean, message: object }} The status.
 */
function connectedStatus() {
  if (tokenState.valid === false) {
    return { connected: false, message: all('statusInvalidToken') };
  }
  const user = tokenUser();
  return {
    connected: true,
    message: user ? all('statusLinked', { user }) : all('statusReadOnly'),
  };
}

/**
 * @description Refresh the list of the devices the user created.
 * @returns {Promise<void>}
 */
async function refreshCreatedDevices() {
  try {
    const devices = await gladys.getDevices();
    createdDevices = new Set(devices.map((device) => device.external_id));
    createdFeatures = new Set(
      devices.flatMap((device) => (device.features ?? []).map((feature) => feature.external_id)),
    );
  } catch (err) {
    logger.warn(`Unable to read the devices: ${err.message}`);
  }
}

/**
 * @description Publish the states of a profile, when its device exists.
 * @param {string} username - The username.
 * @param {object} snapshot - Its snapshot.
 * @returns {Promise<void>}
 */
async function publishStates(username, snapshot) {
  const ids = idsOf(gladys, username);
  if (!createdDevices.has(ids.device)) {
    return;
  }
  await gladys.publishStates(buildStates(gladys, username, snapshot));
  if (createdFeatures.has(ids.feature(FEATURE_KEYS.MUSIC_TITLE))) {
    const nowPlaying = nowPlayingOf(snapshot);
    if (nowPlaying.artwork_url) {
      artworkSources.set(gladys.artworkKey(nowPlaying.artwork_url), nowPlaying.artwork_url);
      // The core caches an artwork one hour: the recent ones are enough.
      if (artworkSources.size > 100) {
        artworkSources.delete(artworkSources.keys().next().value);
      }
      covers.prefetch([imageKeyFromUrl(nowPlaying.artwork_url)]);
    }
    // Diffed by the SDK: an unchanged track sends nothing.
    await gladys.publishNowPlaying(ids.device, nowPlaying, {
      featureExternalIds: nowPlayingFeatureIds(gladys, username),
    });
  }
}

// --- The watcher -----------------------------------------------------------------
const watcher = createWatcher({
  listenbrainz,
  getUsernames: () => config.usernames,
  getIntervalMs: () => config.pollInterval * 1000,
  onRound: async (username, snapshot, { events, changed }) => {
    for (const event of events) {
      const { key, data } = buildSceneEvent(gladys, username, event, textLanguage());
      logger.info(`${username}: ${key} (${data.artist} – ${data.track})`);
      try {
        await gladys.publishSceneEvent(key, data);
      } catch (err) {
        logger.warn(`Unable to publish the scene event ${key}: ${err.message}`);
      }
    }
    if (changed) {
      prefetchCovers(snapshot.tracks);
      await publishStates(username, snapshot);
      gladys.requestWidgetRefresh(WIDGETS.NOW_PLAYING);
      gladys.requestWidgetRefresh(WIDGETS.RECENT_TRACKS);
    }
  },
  onRoundEnd: async ({ errors }) => {
    if (config.usernames.length === 0) {
      return;
    }
    if (
      errors.length === config.usernames.length &&
      errors.every((err) => err.kind === ERROR_KINDS.UNAVAILABLE)
    ) {
      await reportStatus(false, all('statusUnreachable'));
      return;
    }
    if (tokenState.token !== config.userToken || (config.userToken && tokenState.valid === null)) {
      await checkToken();
    }
    const { connected, message } = connectedStatus();
    await reportStatus(connected, message);
  },
  logger,
});

/**
 * @description Report the status when no profile is followed (the rounds do
 * it otherwise).
 * @returns {Promise<void>}
 */
async function statusWithoutProfiles() {
  if (config.usernames.length > 0) {
    return;
  }
  await checkToken();
  await reportStatus(false, all('statusNoProfile'));
}

/**
 * @description Offer a device per followed profile on the Discovery screen,
 * spelled as ListenBrainz spells the username. A profile that does not exist
 * is left out (and logged).
 * @returns {Promise<number>} How many devices were offered.
 */
async function publishDiscoveredDevices() {
  const devices = [];
  for (const username of config.usernames) {
    try {
      const page = await listenbrainz.getListens(username, { count: 1 });
      // The canonical spelling is only known once the profile has a listen;
      // it must stay the same name as the one the watcher uses (the config).
      devices.push(buildDevice(gladys, username, textLanguage()));
      if (page.userName && page.userName !== username) {
        logger.debug(`ListenBrainz spells ${username} as ${page.userName}`);
      }
    } catch (err) {
      if (err.kind === ERROR_KINDS.NOT_FOUND) {
        logger.warn(`ListenBrainz profile "${username}" not found: not offered`);
      } else {
        // ListenBrainz unreachable: offer it anyway, as typed.
        logger.warn(`Unable to check the ListenBrainz profile ${username}: ${err.message}`);
        devices.push(buildDevice(gladys, username, textLanguage()));
      }
    }
  }
  await gladys.publishDiscoveredDevices(devices);
  return devices.length;
}

// --- Love / unlove -----------------------------------------------------------------

/**
 * @description The followed profile of the token's account, if any.
 * @returns {string|null} The username as configured.
 */
function tokenProfile() {
  const user = tokenUser();
  return user ? (config.usernames.find((name) => sameUser(name, user)) ?? null) : null;
}

/**
 * @description Love or unlove a track as the account of the token.
 * @param {{ artist: string, track: string, mbid?: string, msid?: string }} target - The track.
 * @param {boolean} love - false to unlove.
 * @returns {Promise<{ artist: string, track: string }>} The track as found.
 * @throws {Error} Without a valid token, or when the track cannot be identified.
 */
async function setLove(target, love) {
  await checkToken();
  if (!tokenUser()) {
    throw new Error(t(tokenState.valid === false ? 'statusInvalidToken' : 'noToken', 'en'));
  }
  let { artist, track, mbid = '', msid = '' } = target;
  if (!mbid && !msid) {
    const found = await listenbrainz.lookupRecording({ artist, track, token: config.userToken });
    if (!found) {
      throw new Error(
        t('notFoundOnMusicBrainz', 'en', { track: trackLabel({ artist, name: track }) }),
      );
    }
    ({ mbid } = found);
    artist = found.artist;
    track = found.track;
  }
  try {
    await listenbrainz.setFeedback({ token: config.userToken, mbid, msid, score: love ? 1 : 0 });
  } catch (err) {
    if (err.kind === ERROR_KINDS.UNAUTHORIZED) {
      logger.warn('ListenBrainz refused the user token: copy it again from the settings');
      tokenState = { token: config.userToken, valid: false, userName: '' };
      const { connected, message } = connectedStatus();
      await reportStatus(connected, message);
    }
    throw err;
  }
  // The "loved" flags changed: read the profile again for the widgets.
  const followed = tokenProfile();
  if (followed) {
    watcher.refresh(followed, { details: true }).catch(() => {});
  }
  return { artist, track };
}

// --- Profiles of the widgets and scene actions -------------------------------------

/**
 * @description The profile a widget or a scene action targets.
 * @param {unknown} deviceExternalId - The `source: "devices"` value.
 * @returns {string|null} The username, null when none is followed.
 */
function resolveUsername(deviceExternalId) {
  return usernameFromExternalId(deviceExternalId, config.usernames) ?? config.usernames[0] ?? null;
}

/**
 * @description The message of a failed profile read, for a widget.
 * @param {Error} err - The error.
 * @param {string} username - The username.
 * @param {string} lang - The language.
 * @returns {string} The message.
 */
function readErrorMessage(err, username, lang) {
  if (err.kind === ERROR_KINDS.NOT_FOUND) {
    return t('unknownUser', lang, { user: username });
  }
  return t('unavailable', lang);
}

/**
 * @description Resolve the profile of a widget and its snapshot, or the
 * content explaining why there is none.
 * @param {object} settings - The widget settings.
 * @param {string} lang - The user language.
 * @returns {Promise<{ username: string, snapshot: object }|{ content: object }>} The context.
 */
async function widgetProfile(settings, lang) {
  const username = resolveUsername(settings.user);
  if (!username) {
    return { content: messageContent(t('noUser', lang)) };
  }
  try {
    return { username, snapshot: await watcher.get(username, SNAPSHOT_MAX_AGE_MS) };
  } catch (err) {
    logger.warn(`Widget: unable to read ${username}: ${err.message}`);
    return { content: messageContent(readErrorMessage(err, username, lang), 60) };
  }
}

// --- Dashboard widgets -------------------------------------------------------------
gladys.onWidgetGet(WIDGETS.NOW_PLAYING, async ({ settings = {}, language: lang }) => {
  rememberLanguage(lang);
  widgetsShown = true;
  const context = await widgetProfile(settings, lang);
  if (context.content) {
    return context.content;
  }
  prefetchCovers(context.snapshot.tracks.slice(0, 2));
  return buildNowPlayingWidget({
    snapshot: context.snapshot,
    language: lang,
    canLove: sameUser(tokenUser(), context.username),
    now: Date.now(),
  });
});

gladys.onWidgetAction(WIDGETS.NOW_PLAYING, async (actionKey, params) => {
  const target = {
    artist: String(params.artist ?? ''),
    track: String(params.track ?? ''),
    mbid: String(params.mbid ?? ''),
    msid: String(params.msid ?? ''),
  };
  if (!target.artist || !target.track) {
    throw new Error('No track to love');
  }
  if (!config.userToken) {
    return all('noToken');
  }
  const love = actionKey === WIDGET_ACTIONS.LOVE;
  const done = await setLove(target, love);
  return all(love ? 'lovedToast' : 'unlovedToast', {
    track: trackLabel({ artist: done.artist, name: done.track }),
  });
});

gladys.onWidgetGet(WIDGETS.RECENT_TRACKS, async ({ settings = {}, language: lang }) => {
  rememberLanguage(lang);
  widgetsShown = true;
  const context = await widgetProfile(settings, lang);
  if (context.content) {
    return context.content;
  }
  prefetchCovers(context.snapshot.tracks);
  return buildRecentTracksWidget({ snapshot: context.snapshot, language: lang, settings });
});

gladys.onWidgetGet(WIDGETS.TOP_CHARTS, async ({ settings = {}, language: lang }) => {
  rememberLanguage(lang);
  widgetsShown = true;
  const username = resolveUsername(settings.user);
  if (!username) {
    return messageContent(t('noUser', lang));
  }
  const { kind, period, count } = readTopSettings(settings);
  try {
    const raw = await listenbrainz.getTop(username, kind, period, count);
    const entries =
      raw === null
        ? null
        : raw
            .map((entry) => readStat(entry, kind))
            .filter((entry) => entry.name)
            .slice(0, count);
    prefetchCovers(entries ?? []);
    return buildTopWidget({ username, entries, kind, period, language: lang });
  } catch (err) {
    logger.warn(`Widget: unable to read the charts of ${username}: ${err.message}`);
    return messageContent(readErrorMessage(err, username, lang), 60);
  }
});

// Image keys encode the Cover Art Archive image they stand for (see
// images.js): the URL is rebuilt from validated pieces, so only such a cover
// can be fetched.
gladys.onWidgetGetImage(async (imageKey) => {
  if (imageUrlFromKey(imageKey) === null) {
    throw new Error(`Unknown image key: ${imageKey}`);
  }
  return covers.get(imageKey);
});

// The cover of the now playing, through the same cache (the default handler
// of the SDK gives up after 10 seconds, often too short for the Internet
// Archive).
gladys.onMusicGetArtwork(async (key) => {
  const imageKey = imageKeyFromUrl(artworkSources.get(key));
  if (imageKey === null) {
    throw new Error(`Unknown artwork key: ${key}`);
  }
  return covers.get(imageKey);
});

// --- Scene actions -----------------------------------------------------------------

/**
 * @description The profile and fresh snapshot of a scene action.
 * @param {unknown} deviceExternalId - The "Profile" field.
 * @returns {Promise<object>} The snapshot.
 * @throws {Error} When no profile is followed.
 */
async function sceneSnapshot(deviceExternalId) {
  const username = resolveUsername(deviceExternalId);
  if (!username) {
    throw new Error('No ListenBrainz profile is configured');
  }
  return watcher.get(username, SNAPSHOT_MAX_AGE_MS);
}

gladys.onSceneAction(SCENE_ACTIONS.GET_NOW_PLAYING, async (fields) =>
  buildNowPlayingOutputs(await sceneSnapshot(fields.user), textLanguage()),
);

gladys.onSceneAction(SCENE_ACTIONS.GET_STATS, async (fields) => {
  const snapshot = await sceneSnapshot(fields.user);
  const period = TOP_PERIODS.includes(fields.period) ? fields.period : TOP_PERIODS[0];
  const top = async (kind) => {
    try {
      const [first] = (await listenbrainz.getTop(snapshot.username, kind, period, 1)) ?? [];
      return first ? readStat(first, kind) : null;
    } catch (err) {
      logger.warn(`Top ${kind} of ${snapshot.username} unavailable: ${err.message}`);
      return null;
    }
  };
  // One after the other: three stats calls at once are a burst for nothing.
  const topArtist = await top('artists');
  const topAlbum = await top('albums');
  const topTrack = await top('tracks');
  return buildStatsOutputs({
    snapshot,
    topArtist,
    topAlbum,
    topTrack,
    period,
    language: textLanguage(),
  });
});

/**
 * @description Run a love/unlove scene action.
 * @param {object} fields - The action fields.
 * @param {boolean} love - false to unlove.
 * @returns {Promise<object>} The outputs `{ artist, track }`.
 */
async function loveAction(fields, love) {
  await checkToken();
  const user = tokenUser();
  if (!user) {
    throw new Error(
      tokenState.valid === false
        ? 'ListenBrainz refuses the user token: copy it again in the integration settings'
        : 'No ListenBrainz user token: enter it in the integration settings',
    );
  }
  let snapshot = null;
  if (!(fields.artist && fields.track)) {
    snapshot = await watcher.get(tokenProfile() ?? user, SNAPSHOT_MAX_AGE_MS);
  }
  const target = loveTarget(fields, snapshot);
  if (!target) {
    throw new Error('No track to love: give an artist and a track');
  }
  return setLove(target, love);
}

gladys.onSceneAction(SCENE_ACTIONS.LOVE_TRACK, (fields) => loveAction(fields, true));
gladys.onSceneAction(SCENE_ACTIONS.UNLOVE_TRACK, (fields) => loveAction(fields, false));

// --- Configuration screen actions --------------------------------------------------
gladys.onAction(ACTIONS.TEST_CONNECTION, async () => {
  const lines = [];
  if (config.usernames.length === 0) {
    await listenbrainz.call('/stats/sitewide/artists', { query: { count: 1 } });
    lines.push(all('reachable'));
  }
  for (const username of config.usernames) {
    try {
      const count = await listenbrainz.getListenCount(username);
      lines.push(all('profileOk', { user: username, count: count ?? '?' }));
    } catch (err) {
      lines.push(
        all('profileError', (lang) => ({
          user: username,
          error: readErrorMessage(err, username, lang),
        })),
      );
    }
  }
  if (config.userToken || config.tokenMalformed) {
    await checkToken({ force: true });
    const user = tokenUser();
    if (user) {
      lines.push(all('tokenOf', { user }));
      if (!tokenProfile()) {
        lines.push(all('tokenNotFollowed', { user }));
      }
    } else if (tokenState.valid === false) {
      lines.push(all('statusInvalidToken'));
    }
  }
  return Object.fromEntries(
    LANGUAGES.map((lang) => [lang, lines.map((line) => line[lang]).join(' · ')]),
  );
});

// --- Devices -----------------------------------------------------------------------
gladys.onScanRequest(async () => {
  const count = await publishDiscoveredDevices();
  logger.info(`Scan: ${count} ListenBrainz profile(s) offered`);
});

/**
 * @description A device was created, or updated from the Discover tab: read
 * the devices again and publish the states of the profile at once.
 * @param {object} device - The device.
 * @returns {Promise<void>}
 */
async function onDeviceSaved(device) {
  await refreshCreatedDevices();
  const username = usernameFromExternalId(device.external_id, config.usernames);
  const snapshot = username ? watcher.peek(username) : null;
  if (snapshot) {
    // States sent before the device existed were dropped by Gladys: send
    // them again now, and refresh the widgets that pick this profile.
    await publishStates(username, snapshot).catch((err) =>
      logger.warn(`Unable to publish the states of ${username}: ${err.message}`),
    );
    gladys.requestWidgetRefresh(WIDGETS.NOW_PLAYING);
    gladys.requestWidgetRefresh(WIDGETS.RECENT_TRACKS);
  }
}

gladys.onDeviceCreated(onDeviceSaved);
gladys.onDeviceUpdated(onDeviceSaved);

gladys.onDeviceDeleted(refreshCreatedDevices);

// --- Configuration -----------------------------------------------------------------

/**
 * @description Reload the whole config (internal keys included).
 * @param {object} [fallback] - Raw values to use when the read fails.
 * @returns {Promise<void>}
 */
async function loadConfig(fallback) {
  try {
    const raw = await gladys.getConfig();
    config = normalizeConfig(raw);
    language = readLanguage(raw, language);
  } catch (err) {
    if (fallback) {
      config = normalizeConfig(fallback);
    }
    logger.error('Unable to read the configuration', err);
  }
}

gladys.onConfigUpdated(async (rawConfig) => {
  await loadConfig(rawConfig);
  logger.info(
    `Configuration updated: ${config.usernames.length} profile(s), read every ${config.pollInterval} s`,
  );
  watcher.prune();
  watcher.reschedule();
  await checkToken();
  await statusWithoutProfiles();
  await publishDiscoveredDevices().catch((err) =>
    logger.warn(`Unable to offer the devices: ${err.message}`),
  );
  gladys.requestWidgetRefresh(WIDGETS.NOW_PLAYING);
  watcher.round().catch(() => {});
});

// --- Connection lifecycle ----------------------------------------------------------
// Each step on its own: a failing one must not keep the watcher from starting.
gladys.on('connected', async () => {
  await loadConfig();
  await refreshCreatedDevices();
  lastStatus = null;
  await checkToken();
  await statusWithoutProfiles();
  await publishDiscoveredDevices().catch((err) =>
    logger.warn(`Unable to offer the devices: ${err.message}`),
  );
  watcher.start();
});

// --- Graceful shutdown -------------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  watcher.stop();
});

// --- Startup -----------------------------------------------------------------------
logger.info(`Starting the ListenBrainz integration ${version}...`);
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});

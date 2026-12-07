// -----------------------------------------------------------------------------
// The watcher: reads every followed profile on a loop.
//
// Per profile and per round, three read calls, made together:
//   - playing-now: the track playing now (ListenBrainz forgets it when the
//     track should have ended, or after a few minutes without news);
//   - listens (10): the latest listens, and the time of the newest one;
//   - get-feedback (score 1, 5, with metadata): the latest loved tracks, for
//     the "track loved" trigger — optional, its failure costs the trigger one
//     round, nothing else.
// Three more only when something moved (first round, a new listen, another
// track playing, a new loved track, a new day) or every DETAILS_EVERY rounds:
//   - listens since midnight (up to 1000): today's count;
//   - listen-count: the total;
//   - get-feedback-for-recordings: which of the shown tracks are loved.
// At the default 30 s, ten profiles cost one request per second at most,
// below the ListenBrainz limit (about 30 per 10 seconds); the client waits
// for the window when it runs low anyway.
//
// Each round leaves a snapshot per profile, the single source the devices,
// the widgets and the scene actions read from (a widget never costs an extra
// call while the snapshot is fresh). The tracker of the profile turns the
// round into scene events.
//
// The loop is a chain of timeouts, not an interval: a slow round never
// overlaps the next one, and a new poll interval takes effect at once.
// -----------------------------------------------------------------------------

import { createTracker } from './tracker.js';
import { readListen, readFeedback, trackKey } from './tracks.js';
import { startOfDay } from './time.js';
import { MAX_LISTENS_COUNT } from './listenbrainz-api.js';

// Rounds after which the counters are read again even if nothing moved (a
// listen imported with an old date does not change the newest one).
const DETAILS_EVERY = 10;
const RECENT_COUNT = 10;
const LOVED_COUNT = 5;

/**
 * @description Create the watcher.
 * @param {object} options - Options.
 * @param {object} options.listenbrainz - The ListenBrainz client.
 * @param {Function} options.getUsernames - `() => string[]`.
 * @param {Function} options.getIntervalMs - `() => number`.
 * @param {Function} [options.onRound] - `(username, snapshot, { events, changed })`
 * after every successful read of a profile.
 * @param {Function} [options.onRoundEnd] - `({ errors })` after every round,
 * `errors` the ListenBrainzError of each failed profile.
 * @param {Function} [options.now] - `() => number` in ms (for the tests).
 * @param {object} [options.logger] - Logger.
 * @returns {object} The watcher.
 * @example
 * const watcher = createWatcher({ listenbrainz, getUsernames: () => ['rob'], getIntervalMs: () => 30000 });
 */
function createWatcher({
  listenbrainz,
  getUsernames,
  getIntervalMs,
  onRound = () => {},
  onRoundEnd = () => {},
  now = () => Date.now(),
  logger = console,
}) {
  // lowercased username -> { tracker, snapshot, inFlight, lastErrorMessage, roundsSinceDetails }
  const profiles = new Map();
  let timer = null;
  let running = false;

  /**
   * @description The entry of a profile, created on first use.
   * @param {string} username - The username.
   * @returns {object} The entry.
   */
  function entryOf(username) {
    const key = username.toLowerCase();
    if (!profiles.has(key)) {
      profiles.set(key, {
        tracker: createTracker(),
        snapshot: null,
        inFlight: null,
        lastErrorMessage: null,
        roundsSinceDetails: 0,
      });
    }
    return profiles.get(key);
  }

  /**
   * @description Forget the profiles that are not followed any more.
   * @example
   * watcher.prune();
   */
  function prune() {
    const followed = new Set(getUsernames().map((name) => name.toLowerCase()));
    [...profiles.keys()].forEach((key) => {
      if (!followed.has(key)) {
        profiles.delete(key);
      }
    });
  }

  /**
   * @description Read the counters and the loved flags of a profile.
   * @param {string} username - The username.
   * @param {object[]} tracks - The tracks shown (to flag the loved ones).
   * @param {number} midnight - The instant of the last local midnight, in ms.
   * @returns {Promise<{ today: number|null, total: number|null, loved: Map<string, boolean>|null }>}
   * The details (null when a call failed: the previous value is kept).
   */
  async function readDetails(username, tracks, midnight) {
    const mbids = [...new Set(tracks.map((track) => track.mbid).filter(Boolean))];
    const msids = [
      ...new Set(
        tracks
          .filter((track) => !track.mbid)
          .map((track) => track.msid)
          .filter(Boolean),
      ),
    ];
    const [today, total, feedback] = await Promise.all([
      listenbrainz
        .getListens(username, {
          count: MAX_LISTENS_COUNT,
          minTs: Math.floor(midnight / 1000) - 1,
        })
        .then((page) => page.count),
      listenbrainz.getListenCount(username),
      listenbrainz.getFeedbackFor(username, { mbids, msids }).catch((err) => {
        logger.debug(`Feedback of ${username} unavailable: ${err.message}`);
        return null;
      }),
    ]);
    let loved = null;
    if (feedback) {
      loved = new Map();
      feedback.forEach((entry) => {
        const id = entry.recording_mbid || entry.recording_msid;
        if (id) {
          loved.set(String(id).toLowerCase(), entry.score === 1);
        }
      });
    }
    return { today, total, loved };
  }

  /**
   * @description Read a profile once, update its tracker and snapshot.
   * @param {string} username - The username.
   * @returns {Promise<object>} The snapshot.
   */
  async function read(username) {
    const entry = entryOf(username);
    const time = now();
    const [nowRaw, recentPage, lovedRaw] = await Promise.all([
      listenbrainz.getPlayingNow(username),
      listenbrainz.getListens(username, { count: RECENT_COUNT }),
      listenbrainz.getLovedTracks(username, LOVED_COUNT).catch((err) => {
        logger.debug(`Loved tracks of ${username} unavailable: ${err.message}`);
        return null;
      }),
    ]);
    const current = nowRaw ? readListen(nowRaw, { nowPlaying: true }) : null;
    const usable = (track) => track && track.artist && track.name;
    const listens = recentPage.listens.map((raw) => readListen(raw)).filter(usable);
    const currentTrack = usable(current) ? current : null;
    const loved = lovedRaw ? lovedRaw.map(readFeedback) : null;

    const events = entry.tracker.update({ current: currentTrack, now: time });
    if (loved) {
      events.push(...entry.tracker.updateLoved(loved));
    }

    const previous = entry.snapshot;
    const midnight = startOfDay(time);
    const lovedSignature = loved
      ? loved.map((track) => `${track.mbid || track.msid}@${track.playedAt}`).join(',')
      : (previous?.lovedSignature ?? '');
    const tracks = currentTrack ? [currentTrack, ...listens] : listens;
    entry.roundsSinceDetails += 1;
    const needDetails =
      !previous ||
      previous.latestTs !== recentPage.latestTs ||
      previous.midnight !== midnight ||
      trackKey(previous.current) !== trackKey(currentTrack) ||
      previous.lovedSignature !== lovedSignature ||
      entry.roundsSinceDetails >= DETAILS_EVERY;

    let { today = null, total = null, lovedIds = new Map() } = previous ?? {};
    if (previous && previous.midnight !== midnight) {
      today = null;
    }
    if (needDetails) {
      entry.roundsSinceDetails = 0;
      try {
        const details = await readDetails(username, tracks, midnight);
        today = details.today;
        total = details.total;
        if (details.loved) {
          lovedIds = details.loved;
        }
      } catch (err) {
        // Counters stay as they were; the next round tries again.
        entry.roundsSinceDetails = DETAILS_EVERY;
        logger.debug(`Counters of ${username} unavailable: ${err.message}`);
      }
    }

    const flag = (track) => {
      const id = (track.mbid || track.msid).toLowerCase();
      return { ...track, loved: id && lovedIds.has(id) ? lovedIds.get(id) : null };
    };
    const flagged = tracks.map(flag);
    const snapshot = {
      username,
      displayName: recentPage.userName || previous?.displayName || username,
      fetchedAt: time,
      playing: entry.tracker.state.playing,
      current: currentTrack ? flagged[0] : null,
      last: flagged.find((track) => !track.nowPlaying) ?? null,
      tracks: flagged,
      today,
      total,
      latestTs: recentPage.latestTs,
      midnight,
      lovedSignature,
      lovedIds,
    };
    entry.snapshot = snapshot;
    entry.lastErrorMessage = null;
    const changed =
      !previous ||
      previous.playing !== snapshot.playing ||
      trackKey(previous.current) !== trackKey(snapshot.current) ||
      previous.current?.loved !== snapshot.current?.loved ||
      trackKey(previous.last) !== trackKey(snapshot.last) ||
      previous.last?.loved !== snapshot.last?.loved ||
      previous.today !== snapshot.today ||
      previous.total !== snapshot.total;
    try {
      await onRound(username, snapshot, { events, changed });
    } catch (err) {
      logger.warn(`Unable to publish the round of ${username}: ${err.message}`);
    }
    return snapshot;
  }

  /**
   * @description Read a profile now, sharing a read already in flight.
   * @param {string} username - The username.
   * @param {object} [options] - Options.
   * @param {boolean} [options.details] - Read the counters and loved flags
   * again even if nothing moved (after a love from Gladys).
   * @returns {Promise<object>} The snapshot.
   * @example
   * const snapshot = await watcher.refresh('rob');
   */
  function refresh(username, { details = false } = {}) {
    const entry = entryOf(username);
    if (details) {
      entry.roundsSinceDetails = DETAILS_EVERY;
    }
    if (!entry.inFlight) {
      entry.inFlight = read(username).finally(() => {
        entry.inFlight = null;
      });
    }
    return entry.inFlight;
  }

  /**
   * @description The snapshot of a profile, read again when older than `maxAgeMs`.
   * @param {string} username - The username.
   * @param {number} maxAgeMs - The accepted age.
   * @returns {Promise<object>} The snapshot.
   * @example
   * const snapshot = await watcher.get('rob', 60000);
   */
  async function get(username, maxAgeMs) {
    const { snapshot } = entryOf(username);
    if (snapshot && now() - snapshot.fetchedAt <= maxAgeMs) {
      return snapshot;
    }
    return refresh(username);
  }

  /**
   * @description Read every followed profile once.
   * @returns {Promise<{ errors: Error[] }>} The failures of the round.
   * @example
   * await watcher.round();
   */
  async function round() {
    prune();
    const errors = [];
    for (const username of getUsernames()) {
      try {
        await refresh(username);
      } catch (err) {
        errors.push(err);
        const entry = entryOf(username);
        // Logged once per distinct failure, not every 30 seconds.
        if (entry.lastErrorMessage !== err.message) {
          entry.lastErrorMessage = err.message;
          logger.warn(`Unable to read the ListenBrainz profile ${username}: ${err.message}`);
        }
      }
    }
    try {
      await onRoundEnd({ errors });
    } catch (err) {
      logger.warn(`Round end handler failed: ${err.message}`);
    }
    return { errors };
  }

  /**
   * @description Schedule the next round.
   */
  function schedule() {
    // Already scheduled: a stop/start during a round must not chain twice.
    if (!running || timer) {
      return;
    }
    timer = setTimeout(async () => {
      timer = null;
      await round();
      schedule();
    }, getIntervalMs());
  }

  return {
    refresh,
    get,
    round,
    prune,
    /**
     * @description The last snapshot of a profile, without reading.
     * @param {string} username - The username.
     * @returns {object|null} The snapshot.
     */
    peek(username) {
      return profiles.get(username.toLowerCase())?.snapshot ?? null;
    },
    /**
     * @description Start the loop: one round now, then every interval.
     * @example
     * watcher.start();
     */
    start() {
      if (running) {
        return;
      }
      running = true;
      round().finally(schedule);
    },
    /**
     * @description Stop the loop (a round in progress completes).
     * @example
     * watcher.stop();
     */
    stop() {
      running = false;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
    /**
     * @description Reschedule the next round with the current interval.
     * @example
     * watcher.reschedule();
     */
    reschedule() {
      if (running && timer) {
        clearTimeout(timer);
        timer = null;
        schedule();
      }
    },
  };
}

export { createWatcher, DETAILS_EVERY };

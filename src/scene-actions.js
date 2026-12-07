// -----------------------------------------------------------------------------
// Scene actions of the ListenBrainz integration.
//
//   - `get_now_playing`  what a profile is listening to (or listened to last);
//   - `get_stats`        today's and total listens, and the top artist,
//                        album and track over a period;
//   - `love_track` / `unlove_track`  as the account of the user token: a
//                        given track, or when the fields are empty the one
//                        playing now (or the last one listened to).
// get_now_playing and get_stats target a profile through a
// `source: "devices"` select; empty = the first followed profile.
// -----------------------------------------------------------------------------

import { t } from './i18n.js';
import { trackLabel } from './tracks.js';
import { formatDateTime } from './time.js';

const SCENE_ACTIONS = {
  GET_NOW_PLAYING: 'get_now_playing',
  GET_STATS: 'get_stats',
  LOVE_TRACK: 'love_track',
  UNLOVE_TRACK: 'unlove_track',
};

/**
 * @description Outputs of "get what is playing".
 * @param {object} snapshot - The snapshot of the profile.
 * @param {string} language - Language of the summary.
 * @returns {object} The outputs.
 * @example
 * buildNowPlayingOutputs(snapshot, 'fr');
 */
function buildNowPlayingOutputs(snapshot, language) {
  const track = snapshot.current ?? snapshot.last;
  const values = { user: snapshot.username, track: trackLabel(track) };
  let summary = t('summaryNothing', language, values);
  if (snapshot.playing && snapshot.current) {
    summary = t('summaryPlaying', language, values);
  } else if (track) {
    summary = t('summaryLast', language, values);
  }
  return {
    user_name: snapshot.username,
    playing: Boolean(snapshot.playing && snapshot.current),
    artist: track?.artist ?? '',
    track: track?.name ?? '',
    album: track?.album ?? '',
    loved: track?.loved === true,
    url: track?.url ?? '',
    played_at: Number.isFinite(track?.playedAt) ? formatDateTime(track.playedAt, language) : '',
    summary,
  };
}

/**
 * @description Outputs of "get the listening statistics".
 * @param {object} options - Options.
 * @param {object} options.snapshot - The snapshot of the profile.
 * @param {object|null} options.topArtist - The top artist (read by readStat).
 * @param {object|null} options.topAlbum - The top album.
 * @param {object|null} options.topTrack - The top track.
 * @param {string} options.period - The period.
 * @param {string} options.language - Language of the summary.
 * @returns {object} The outputs.
 * @example
 * buildStatsOutputs({ snapshot, topArtist, topAlbum, topTrack, period: 'week', language: 'en' });
 */
function buildStatsOutputs({ snapshot, topArtist, topAlbum, topTrack, period, language }) {
  const outputs = {
    user_name: snapshot.username,
    listens_today: Number.isInteger(snapshot.today) ? snapshot.today : null,
    listens_total: Number.isInteger(snapshot.total) ? snapshot.total : null,
    top_artist: topArtist?.name ?? '',
    top_artist_plays: topArtist?.playcount ?? null,
    top_album: topAlbum ? trackLabel({ artist: topAlbum.artist, name: topAlbum.name }) : '',
    top_track: topTrack ? trackLabel({ artist: topTrack.artist, name: topTrack.name }) : '',
  };
  outputs.summary = t('summaryStats', language, {
    user: snapshot.username,
    today: outputs.listens_today ?? '?',
    total: outputs.listens_total ?? '?',
    period: t(`period_${period}`, language),
    artist: outputs.top_artist || '–',
  });
  return outputs;
}

/**
 * @description The track a love/unlove action targets.
 * @param {object} fields - The action fields `{ artist, track }`.
 * @param {object|null} snapshot - The snapshot of the token's profile.
 * @returns {{ artist: string, track: string, mbid: string, msid: string }|null}
 * The track (ids empty for typed fields: they are looked up), null when
 * neither the fields nor the profile give one.
 * @example
 * loveTarget({ artist: '', track: '' }, snapshot);
 */
function loveTarget(fields, snapshot) {
  const artist = typeof fields?.artist === 'string' ? fields.artist.trim() : '';
  const track = typeof fields?.track === 'string' ? fields.track.trim() : '';
  if (artist && track) {
    return { artist, track, mbid: '', msid: '' };
  }
  const current = snapshot?.current ?? snapshot?.last;
  return current
    ? {
        artist: current.artist,
        track: current.name,
        mbid: current.mbid ?? '',
        msid: current.msid ?? '',
      }
    : null;
}

export { SCENE_ACTIONS, buildNowPlayingOutputs, buildStatsOutputs, loveTarget };

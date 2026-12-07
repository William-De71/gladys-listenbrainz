// -----------------------------------------------------------------------------
// Reading the ListenBrainz answers.
//
// A listen is `{ listened_at, recording_msid, user_name, track_metadata }`:
//   - `track_metadata.artist_name / track_name / release_name`: what the
//     player sent, always there;
//   - `track_metadata.additional_info`: what the player sent beyond that
//     (recording_mbid, release_mbid… when it knows them);
//   - `track_metadata.mbid_mapping`: what ListenBrainz matched in
//     MusicBrainz afterwards (recording_mbid, caa_release_mbid + caa_id for
//     the cover). Absent on a track playing now and on unmatched listens.
// A feedback (loved track) carries `created` and `recording_mbid` /
// `recording_msid`, with `track_metadata` when asked for (metadata=true).
// Statistics entries are flat: artist_name, release_name, track_name,
// listen_count, caa_release_mbid, caa_id, *_mbid.
// Everything is flattened here into plain objects, so the rest of the code
// never sees those shapes.
// -----------------------------------------------------------------------------

import { coverUrl, isMbid } from './images.js';

const MUSICBRAINZ_URL = 'https://musicbrainz.org';

/**
 * @description Read a trimmed string.
 * @param {unknown} value - The value.
 * @returns {string} The text, '' when absent.
 * @example
 * text(' a '); // -> 'a'
 */
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * @description Read a non-negative integer.
 * @param {unknown} value - The value.
 * @returns {number|null} The integer, null when unreadable.
 * @example
 * readCount(12); // -> 12
 */
function readCount(value) {
  const number = Number(value);
  return value !== null && value !== '' && Number.isInteger(number) && number >= 0 ? number : null;
}

/**
 * @description The MusicBrainz page of an entity.
 * @param {string} type - 'recording' | 'release' | 'artist'.
 * @param {unknown} mbid - Its MBID.
 * @returns {string} The URL, '' without a valid MBID.
 * @example
 * musicbrainzUrl('recording', '30d08f4c-d825-4ae1-b79c-44242cddd7c0');
 */
function musicbrainzUrl(type, mbid) {
  return isMbid(mbid) ? `${MUSICBRAINZ_URL}/${type}/${mbid.toLowerCase()}` : '';
}

/**
 * @description Flatten a `track_metadata` object.
 * @param {object} meta - The track metadata.
 * @returns {object} The track fields.
 */
function readMetadata(meta) {
  const info = meta?.additional_info ?? {};
  const mapping = meta?.mbid_mapping ?? {};
  const mbid = isMbid(mapping.recording_mbid)
    ? mapping.recording_mbid
    : isMbid(info.recording_mbid)
      ? info.recording_mbid
      : '';
  let image = null;
  if (isMbid(mapping.caa_release_mbid) && Number.isSafeInteger(mapping.caa_id)) {
    image = coverUrl(mapping.caa_release_mbid, mapping.caa_id);
  } else if (isMbid(info.release_mbid)) {
    image = coverUrl(info.release_mbid);
  }
  return {
    artist: text(meta?.artist_name),
    name: text(meta?.track_name) || text(mapping.recording_name),
    album: text(meta?.release_name),
    mbid: mbid.toLowerCase(),
    url: musicbrainzUrl('recording', mbid),
    image,
  };
}

/**
 * @description Flatten one listen (recent or playing now).
 * @param {object} raw - The raw listen.
 * @param {object} [options] - Options.
 * @param {boolean} [options.nowPlaying] - It comes from playing-now.
 * @returns {{ artist: string, name: string, album: string, mbid: string,
 * msid: string, url: string, image: string|null, nowPlaying: boolean,
 * playedAt: number|null, loved: boolean|null }} The track (playedAt in ms).
 * @example
 * readListen({ listened_at: 1700000000, track_metadata: { artist_name: 'Daft Punk', track_name: 'One More Time' } });
 */
function readListen(raw, { nowPlaying = false } = {}) {
  const at = readCount(raw?.listened_at);
  return {
    ...readMetadata(raw?.track_metadata),
    msid: text(raw?.recording_msid),
    nowPlaying,
    playedAt: nowPlaying || at === null ? null : at * 1000,
    loved: null,
  };
}

/**
 * @description Flatten one feedback (a loved track).
 * @param {object} raw - The raw feedback.
 * @returns {object} The track, `playedAt` being the time it was loved (ms).
 * @example
 * readFeedback({ created: 1741972335, recording_mbid: '…', track_metadata: {…} });
 */
function readFeedback(raw) {
  const meta = readMetadata(raw?.track_metadata);
  const created = readCount(raw?.created);
  const mbid = isMbid(raw?.recording_mbid) ? raw.recording_mbid.toLowerCase() : meta.mbid;
  return {
    ...meta,
    mbid,
    url: meta.url || musicbrainzUrl('recording', mbid),
    msid: text(raw?.recording_msid),
    nowPlaying: false,
    playedAt: created === null ? null : created * 1000,
    loved: true,
  };
}

/**
 * @description Flatten one statistics entry.
 * @param {object} raw - The raw entry.
 * @param {string} kind - 'artists' | 'albums' | 'tracks'.
 * @returns {{ name: string, artist: string, album: string, image: string|null,
 * url: string, playcount: number|null }} The entry.
 * @example
 * readStat({ artist_name: 'Wax Tailor', listen_count: 4298 }, 'artists');
 */
function readStat(raw, kind) {
  const image =
    kind !== 'artists' && isMbid(raw?.caa_release_mbid) && Number.isSafeInteger(raw?.caa_id)
      ? coverUrl(raw.caa_release_mbid, raw.caa_id)
      : null;
  const firstArtist = Array.isArray(raw?.artist_mbids) ? raw.artist_mbids[0] : raw?.artist_mbid;
  if (kind === 'artists') {
    return {
      name: text(raw?.artist_name),
      artist: '',
      album: '',
      image: null,
      url: musicbrainzUrl('artist', raw?.artist_mbid ?? firstArtist),
      playcount: readCount(raw?.listen_count),
    };
  }
  if (kind === 'albums') {
    return {
      name: text(raw?.release_name),
      artist: text(raw?.artist_name),
      album: '',
      image,
      url: musicbrainzUrl('release', raw?.release_mbid),
      playcount: readCount(raw?.listen_count),
    };
  }
  return {
    name: text(raw?.track_name),
    artist: text(raw?.artist_name),
    album: text(raw?.release_name),
    image,
    url: musicbrainzUrl('recording', raw?.recording_mbid),
    playcount: readCount(raw?.listen_count),
  };
}

/**
 * @description Identity of a track, to tell "a new track" from "the same one".
 * @param {object|null} track - The track.
 * @returns {string} The key, '' for no track.
 * @example
 * trackKey({ artist: 'Daft Punk', name: 'One More Time', album: 'Discovery' });
 */
function trackKey(track) {
  if (!track) {
    return '';
  }
  return [track.artist, track.name, track.album]
    .map((part) => String(part ?? '').toLowerCase())
    .join('\u0000');
}

/**
 * @description "Artist – Track", the way a track is named in one line.
 * @param {object|null} track - The track.
 * @returns {string} The label, '' for no track.
 * @example
 * trackLabel({ artist: 'Daft Punk', name: 'One More Time' }); // -> 'Daft Punk – One More Time'
 */
function trackLabel(track) {
  return track ? `${track.artist} – ${track.name}` : '';
}

export { readCount, readListen, readFeedback, readStat, musicbrainzUrl, trackKey, trackLabel };

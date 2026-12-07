// Shapes of the ListenBrainz answers (as the API sends them) and a stand-in
// for the SDK external ids.

export const NOW = Date.parse('2026-10-11T10:00:00Z');

export const RELEASE = 'f1418001-7f1e-46af-bfdb-95faeded8841';
export const RECORDING = '30d08f4c-d825-4ae1-b79c-44242cddd7c0';
export const COVER = `https://coverartarchive.org/release/${RELEASE}/32916450708-250.jpg`;

let counter = 0;

/**
 * @description A made-up MBID, different on every call.
 * @returns {string} The MBID.
 */
export function mbid() {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

/**
 * @description A raw `track_metadata`.
 * @param {object} [options] - Options.
 * @returns {object} The metadata.
 */
export function rawMeta({
  artist = 'Daft Punk',
  name = 'One More Time',
  album = 'Discovery',
  recording = RECORDING,
  mapped = true,
} = {}) {
  const meta = {
    artist_name: artist,
    track_name: name,
    release_name: album,
    additional_info: { submission_client: 'navidrome' },
  };
  if (mapped) {
    meta.mbid_mapping = {
      recording_mbid: recording,
      recording_name: name,
      caa_release_mbid: RELEASE,
      caa_id: 32916450708,
      release_mbid: RELEASE,
    };
  }
  return meta;
}

/**
 * @description A raw listen (listens endpoint), or a playing-now one.
 * @param {object} [options] - Options (rawMeta ones too).
 * @returns {object} The raw listen.
 */
export function rawListen({ playedAt = null, nowPlaying = false, msid, ...meta } = {}) {
  const raw = {
    track_metadata: rawMeta({ ...meta, mapped: nowPlaying ? false : meta.mapped }),
    user_name: 'Rob',
  };
  if (nowPlaying) {
    raw.playing_now = true;
  } else {
    raw.listened_at = Math.floor((playedAt ?? NOW) / 1000);
    raw.recording_msid = msid ?? mbid();
  }
  return raw;
}

/**
 * @description A raw loved-track feedback (with metadata).
 * @param {object} [options] - Options.
 * @returns {object} The raw feedback.
 */
export function rawLoved({ lovedAt = NOW, recording = mbid(), ...meta } = {}) {
  return {
    created: Math.floor(lovedAt / 1000),
    recording_mbid: recording,
    recording_msid: null,
    score: 1,
    track_metadata: rawMeta({ ...meta, recording }),
    user_id: 'rob',
  };
}

/** A stand-in for the SDK, building the same external ids. */
export const fakeGladys = {
  externalIds(type, platformId) {
    const device = `ext:listenbrainz:${type}:${platformId}`;
    return { device, feature: (key) => `${device}:${key}` };
  },
};

export const silent = { debug() {}, info() {}, warn() {}, error() {} };

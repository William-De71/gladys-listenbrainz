// -----------------------------------------------------------------------------
// Cover images of the widgets.
//
// A widget refers to an image by a key (`^[a-z0-9][a-z0-9-]{0,63}$`); the core
// asks for its bytes through onWidgetGetImage and caches them one hour per
// key. ListenBrainz gives no image itself: covers come from the Cover Art
// Archive, by release MBID:
//   https://coverartarchive.org/release/<release mbid>/<image id>-250.jpg
//   https://coverartarchive.org/release/<release mbid>/front-250.jpg
// The first form is what a mapped listen carries (`caa_release_mbid` and
// `caa_id`: an image known to exist); the second is the fallback of a track
// playing now, which only has the release MBID its player sent (it may 404).
//
// The key encodes the MBID (without dashes) and the image id ("caa-<32 hex>-
// <digits|front>"): the handler rebuilds the URL from the key alone — after a
// restart too — and can only ever fetch a Cover Art Archive image, never an
// arbitrary URL. 250 px thumbnails weigh a few dozen KB.
// -----------------------------------------------------------------------------

const COVER_HOST = 'https://coverartarchive.org';
const COVER_SIZE = '250';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COVER_URL_REGEX =
  /^https:\/\/coverartarchive\.org\/release\/([0-9a-f-]{36})\/(\d{1,20}|front)-250\.jpg$/i;
const IMAGE_KEY_REGEX = /^caa-([0-9a-f]{32})-(\d{1,20}|front)$/;

/**
 * @description Whether a value is a MusicBrainz id.
 * @param {unknown} value - The value.
 * @returns {boolean} True for a UUID.
 * @example
 * isMbid('f1418001-7f1e-46af-bfdb-95faeded8841'); // -> true
 */
function isMbid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

/**
 * @description The URL of a release cover.
 * @param {string} releaseMbid - The release MBID.
 * @param {number|string|null} [imageId] - The image id; absent = the front cover.
 * @returns {string|null} The URL, null without a valid MBID.
 * @example
 * coverUrl('f1418001-7f1e-46af-bfdb-95faeded8841', 32916450708);
 * // -> 'https://coverartarchive.org/release/f1418001-…/32916450708-250.jpg'
 */
function coverUrl(releaseMbid, imageId) {
  if (!isMbid(releaseMbid)) {
    return null;
  }
  const id =
    (Number.isSafeInteger(imageId) && imageId > 0) ||
    (typeof imageId === 'string' && /^\d{1,20}$/.test(imageId))
      ? String(imageId)
      : 'front';
  return `${COVER_HOST}/release/${releaseMbid.toLowerCase()}/${id}-${COVER_SIZE}.jpg`;
}

/**
 * @description Turn a cover URL into a widget image key.
 * @param {string|null} url - The cover URL.
 * @returns {string|null} The key, null for no image or a URL that is not a
 * Cover Art Archive thumbnail built by coverUrl.
 * @example
 * imageKeyFromUrl('https://coverartarchive.org/release/f1418001-7f1e-46af-bfdb-95faeded8841/front-250.jpg');
 * // -> 'caa-f14180017f1e46afbfdb95faeded8841-front'
 */
function imageKeyFromUrl(url) {
  if (typeof url !== 'string') {
    return null;
  }
  const match = COVER_URL_REGEX.exec(url);
  if (!match || !isMbid(match[1])) {
    return null;
  }
  return `caa-${match[1].toLowerCase().replaceAll('-', '')}-${match[2].toLowerCase()}`;
}

/**
 * @description Rebuild the cover URL of a widget image key.
 * @param {string} key - The key.
 * @returns {string|null} The URL, null for a key this integration never produced.
 * @example
 * imageUrlFromKey('caa-f14180017f1e46afbfdb95faeded8841-front');
 */
function imageUrlFromKey(key) {
  const match = IMAGE_KEY_REGEX.exec(String(key));
  if (!match) {
    return null;
  }
  const hex = match[1];
  const mbid = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
  return `${COVER_HOST}/release/${mbid}/${match[2]}-${COVER_SIZE}.jpg`;
}

export { isMbid, coverUrl, imageKeyFromUrl, imageUrlFromKey };

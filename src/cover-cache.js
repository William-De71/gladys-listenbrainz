// -----------------------------------------------------------------------------
// In-memory cache of the covers.
//
// The Cover Art Archive redirects to the Internet Archive, which is slow and
// uneven: a 250 px thumbnail took 3 to 20 seconds on 2026-12-07, with some
// 502s. The core waits 15 seconds for an image, then caches it one hour by
// key. So:
//   - a cover is downloaded once, with a generous timeout, and kept here
//     (about 30 KB each, the oldest dropped beyond MAX_ENTRIES);
//   - a request waits at most REPLY_WITHIN_MS: a download still running then
//     goes on in the background, and the next render of the widget (the core
//     asks again) finds the cover here;
//   - the covers a widget is about to show are prefetched as soon as a round
//     sees them, a few at a time, so the first render rarely waits;
//   - a failed download is not retried for RETRY_AFTER_MS (no hammering of
//     a release without cover).
// -----------------------------------------------------------------------------

const MAX_ENTRIES = 300;
const REPLY_WITHIN_MS = 12000;
const RETRY_AFTER_MS = 10 * 60 * 1000;
const CONCURRENCY = 2;

/**
 * @description Create the cover cache.
 * @param {object} options - Options.
 * @param {Function} options.download - `(imageKey) => Promise<string>` raw base64.
 * @param {Function} [options.now] - `() => number` in ms (for the tests).
 * @param {Function} [options.wait] - `(ms) => Promise` (for the tests).
 * @param {object} [options.logger] - Logger.
 * @returns {object} `{ get, prefetch, size }`.
 * @example
 * const covers = createCoverCache({ download: (key) => lb.fetchImage(imageUrlFromKey(key)) });
 */
function createCoverCache({
  download,
  now = () => Date.now(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.()),
  logger = console,
}) {
  const images = new Map(); // key -> base64, oldest first
  const failures = new Map(); // key -> time of the failure
  const inFlight = new Map(); // key -> Promise<string>
  const queue = [];
  let running = 0;

  /**
   * @description Keep an image, dropping the oldest beyond the bound.
   * @param {string} key - The key.
   * @param {string} image - The base64.
   */
  function remember(key, image) {
    images.delete(key);
    images.set(key, image);
    while (images.size > MAX_ENTRIES) {
      images.delete(images.keys().next().value);
    }
  }

  /**
   * @description Download a cover once, sharing a download in flight.
   * @param {string} key - The key.
   * @returns {Promise<string>} The base64.
   */
  function load(key) {
    if (!inFlight.has(key)) {
      const promise = download(key)
        .then((image) => {
          remember(key, image);
          failures.delete(key);
          return image;
        })
        .catch((err) => {
          failures.set(key, now());
          logger.debug(`Cover ${key} unavailable: ${err.message}`);
          throw err;
        })
        .finally(() => inFlight.delete(key));
      // A background download must never be an unhandled rejection.
      promise.catch(() => {});
      inFlight.set(key, promise);
    }
    return inFlight.get(key);
  }

  /**
   * @description Whether a key failed recently.
   * @param {string} key - The key.
   * @returns {boolean} True while it should not be tried again.
   */
  function failedRecently(key) {
    const at = failures.get(key);
    return at !== undefined && now() - at < RETRY_AFTER_MS;
  }

  /**
   * @description Run the queued prefetches, a few at a time.
   */
  function pump() {
    while (running < CONCURRENCY && queue.length > 0) {
      const key = queue.shift();
      if (images.has(key) || inFlight.has(key) || failedRecently(key)) {
        continue;
      }
      running += 1;
      load(key)
        .catch(() => {})
        .finally(() => {
          running -= 1;
          pump();
        });
    }
  }

  return {
    /**
     * @description The bytes of a cover, for the core.
     * @param {string} key - The image key.
     * @returns {Promise<string>} The raw base64.
     * @throws {Error} When the download failed or is still running.
     */
    async get(key) {
      if (images.has(key)) {
        const image = images.get(key);
        remember(key, image);
        return image;
      }
      if (failedRecently(key) && !inFlight.has(key)) {
        throw new Error(`Cover ${key} unavailable (failed recently)`);
      }
      const pending = load(key);
      const timeout = wait(REPLY_WITHIN_MS).then(() => {
        throw new Error(`Cover ${key} still downloading`);
      });
      return Promise.race([pending, timeout]);
    },

    /**
     * @description Download covers ahead of the widgets.
     * @param {Array<string|null>} keys - The image keys (null skipped).
     */
    prefetch(keys) {
      for (const key of keys) {
        if (key && !images.has(key) && !queue.includes(key)) {
          queue.push(key);
        }
      }
      pump();
    },

    /**
     * @description How many covers are kept.
     * @returns {number} The count.
     */
    size() {
      return images.size;
    },
  };
}

export { createCoverCache, MAX_ENTRIES, REPLY_WITHIN_MS, RETRY_AFTER_MS };

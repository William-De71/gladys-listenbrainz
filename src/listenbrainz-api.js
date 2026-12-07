// -----------------------------------------------------------------------------
// Client of the ListenBrainz API (https://listenbrainz.readthedocs.io).
//
// Base URL `https://api.listenbrainz.org/1`, JSON in and out. Reading a
// profile needs nothing: listens, "playing now", statistics and feedback are
// public. The user token (copied from listenbrainz.org/settings) is only sent
// where it is required: validate-token, the metadata lookup and the
// recording feedback (love / unlove).
//
// Errors are `{ code, error }` with a real HTTP status: 404 unknown user,
// 401 bad token, 400 bad parameters, 429 rate limited. A 204 means "no
// statistics computed yet" for the stats endpoints.
//
// Rate limit: every answer carries X-RateLimit-Remaining and
// X-RateLimit-Reset-In (30 requests per 10 seconds or so, per IP). The client
// waits for the window to reset before it runs dry, and waits then retries
// once after a 429.
//
// MetaBrainz sometimes answers with an HTML "Verifying your browser" page
// instead of JSON (bot protection, seen on 2026-12-07 for a few seconds):
// any non-JSON answer is a transient failure, retried once, then reported as
// "unavailable" until the next round.
// -----------------------------------------------------------------------------

const API_URL = 'https://api.listenbrainz.org/1';
const REQUEST_TIMEOUT_MS = 10000;
const COVER_TIMEOUT_MS = 30000;
const RETRY_DELAY_MS = 1500;
const MAX_RATE_WAIT_MS = 15000;
const MAX_IMAGE_BYTES = 300 * 1024;
// The most a single `listens` request returns.
const MAX_LISTENS_COUNT = 1000;

const ERROR_KINDS = {
  NOT_FOUND: 'not_found',
  UNAUTHORIZED: 'unauthorized',
  BAD_REQUEST: 'bad_request',
  RATE_LIMITED: 'rate_limited',
  UNAVAILABLE: 'unavailable',
};

// Statistics: the widget / scene kind -> [endpoint, payload list].
const STAT_KINDS = {
  artists: ['artists', 'artists'],
  albums: ['releases', 'releases'],
  tracks: ['recordings', 'recordings'],
};

/**
 * @description Error of a ListenBrainz call: its kind (ERROR_KINDS) and the
 * HTTP status (0 for a network failure).
 */
class ListenBrainzError extends Error {
  /**
   * @param {string} message - The message.
   * @param {object} [details] - Details.
   * @param {string} [details.kind] - One of ERROR_KINDS.
   * @param {number} [details.status] - The HTTP status.
   */
  constructor(message, { kind = ERROR_KINDS.UNAVAILABLE, status = 0 } = {}) {
    super(message);
    this.name = 'ListenBrainzError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * @description The kind of an HTTP error status.
 * @param {number} status - The HTTP status.
 * @returns {string} One of ERROR_KINDS.
 * @example
 * kindOfStatus(404); // -> 'not_found'
 */
function kindOfStatus(status) {
  if (status === 404) {
    return ERROR_KINDS.NOT_FOUND;
  }
  if (status === 401 || status === 403) {
    return ERROR_KINDS.UNAUTHORIZED;
  }
  if (status === 429) {
    return ERROR_KINDS.RATE_LIMITED;
  }
  if (status >= 400 && status < 500) {
    return ERROR_KINDS.BAD_REQUEST;
  }
  return ERROR_KINDS.UNAVAILABLE;
}

/**
 * @description Build the User-Agent MetaBrainz asks for: the product and its URL.
 * @param {object} options - Options.
 * @param {string} options.name - The package name.
 * @param {string} options.version - The integration version.
 * @param {string} [options.homepage] - The project URL.
 * @returns {string} The User-Agent header.
 * @example
 * buildUserAgent({ name: 'gladys-listenbrainz', version: '0.1.0', homepage: 'https://github.com/William-De71/gladys-listenbrainz' });
 */
function buildUserAgent({ name, version, homepage = '' }) {
  return homepage ? `${name}/${version} (+${homepage})` : `${name}/${version}`;
}

/**
 * @description Read the image type from its first bytes.
 * @param {Buffer} buffer - The bytes.
 * @returns {string|null} 'png', 'jpeg', 'webp' or null for anything else.
 * @example
 * imageType(Buffer.from([0xff, 0xd8, 0xff])); // -> 'jpeg'
 */
function imageType(buffer) {
  if (buffer.length >= 8 && buffer.readUInt32BE(0) === 0x89504e47) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/**
 * @description Whether a final image URL is still on the Cover Art Archive
 * (which redirects to the Internet Archive).
 * @param {string} url - The URL after redirects.
 * @returns {boolean} True for coverartarchive.org or *.archive.org over https.
 * @example
 * isCoverHost('https://ia800.us.archive.org/…'); // -> true
 */
function isCoverHost(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'https:' &&
      (hostname === 'coverartarchive.org' ||
        hostname === 'archive.org' ||
        hostname.endsWith('.archive.org'))
    );
  } catch {
    return false;
  }
}

/**
 * @description Create the ListenBrainz client.
 * @param {object} options - Options.
 * @param {Function} options.getUserAgent - `() => string`.
 * @param {Function} [options.fetchImpl] - fetch implementation (for the tests).
 * @param {Function} [options.sleep] - `(ms) => Promise` (for the tests).
 * @param {Function} [options.now] - `() => number` in ms (for the tests).
 * @returns {object} The client.
 * @example
 * const lb = createListenBrainzClient({ getUserAgent: () => ua });
 */
function createListenBrainzClient({
  getUserAgent,
  fetchImpl = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
}) {
  // What the last answer said about the rate limit window.
  const rate = { remaining: null, resetAt: 0 };

  /**
   * @description Remember the rate limit headers of an answer.
   * @param {Response} response - The answer.
   */
  function readRateHeaders(response) {
    const remaining = Number(response.headers?.get?.('x-ratelimit-remaining'));
    const resetIn = Number(response.headers?.get?.('x-ratelimit-reset-in'));
    if (Number.isFinite(remaining)) {
      rate.remaining = remaining;
    }
    if (Number.isFinite(resetIn)) {
      rate.resetAt = now() + resetIn * 1000;
    }
  }

  /**
   * @description Wait for the window to reset when it is (nearly) used up.
   * @returns {Promise<void>}
   */
  async function throttle() {
    if (rate.remaining !== null && rate.remaining <= 1) {
      const wait = Math.min(MAX_RATE_WAIT_MS, rate.resetAt - now());
      if (wait > 0) {
        await sleep(wait);
      }
      rate.remaining = null;
    }
  }

  /**
   * @description Send one request and decode the answer.
   * @param {string} path - The path under the base URL, query included.
   * @param {object} init - fetch options.
   * @returns {Promise<object|null>} The decoded body, null for a 204.
   * @throws {ListenBrainzError} On an error answer.
   */
  async function send(path, init) {
    await throttle();
    let response;
    try {
      response = await fetchImpl(`${API_URL}${path}`, {
        ...init,
        headers: { 'User-Agent': getUserAgent(), Accept: 'application/json', ...init.headers },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new ListenBrainzError(`ListenBrainz ${path} failed: ${err.message}`);
    }
    readRateHeaders(response);
    if (response.status === 204) {
      return null;
    }
    const type = response.headers?.get?.('content-type') ?? '';
    const body = type.includes('json') ? await response.json().catch(() => undefined) : undefined;
    if (response.ok && body !== undefined) {
      return body;
    }
    if (response.ok) {
      // An HTML page (bot check of the reverse proxy): not an answer.
      throw new ListenBrainzError(`ListenBrainz ${path}: not a JSON answer`, {
        status: response.status,
      });
    }
    const detail = body && typeof body.error === 'string' ? body.error : `HTTP ${response.status}`;
    throw new ListenBrainzError(`ListenBrainz ${path}: ${detail}`, {
      kind: kindOfStatus(response.status),
      status: response.status,
    });
  }

  /**
   * @description Call the API, retried once on a transient failure or a 429.
   * @param {string} path - The path, without the base URL.
   * @param {object} [options] - Options.
   * @param {object} [options.query] - Query parameters (undefined/null/'' dropped).
   * @param {string} [options.token] - The user token, for authenticated calls.
   * @param {object} [options.json] - A JSON body: the call is then a POST.
   * @returns {Promise<object|null>} The decoded body, null for a 204.
   * @throws {ListenBrainzError} On an error answer.
   */
  async function call(path, { query = {}, token, json } = {}) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        params.set(key, String(value));
      }
    });
    const encoded = params.toString();
    const fullPath = encoded ? `${path}?${encoded}` : path;
    const headers = {};
    if (token) {
      headers.Authorization = `Token ${token}`;
    }
    const init = { method: 'GET', headers };
    if (json !== undefined) {
      init.method = 'POST';
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(json);
    }

    let lastError;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await send(fullPath, init);
      } catch (err) {
        lastError = err;
        if (err.kind === ERROR_KINDS.RATE_LIMITED) {
          await sleep(Math.min(MAX_RATE_WAIT_MS, Math.max(RETRY_DELAY_MS, rate.resetAt - now())));
        } else if (err.kind === ERROR_KINDS.UNAVAILABLE) {
          await sleep(RETRY_DELAY_MS);
        } else {
          throw err;
        }
      }
    }
    throw lastError;
  }

  const userPath = (user) => `/user/${encodeURIComponent(user)}`;

  return {
    call,

    /**
     * @description The track a user is playing now, if any.
     * @param {string} user - The username.
     * @returns {Promise<object|null>} The raw listen, null when nothing plays.
     */
    async getPlayingNow(user) {
      const body = await call(`${userPath(user)}/playing-now`);
      const [listen] = body?.payload?.listens ?? [];
      return listen ?? null;
    },

    /**
     * @description The latest listens of a user, newest first.
     * @param {string} user - The username.
     * @param {object} [options] - Options.
     * @param {number} [options.count] - How many (at most 1000).
     * @param {number} [options.minTs] - Only listens after this unix time (s).
     * @returns {Promise<{ listens: object[], count: number, latestTs: number|null,
     * userName: string }>} The listens.
     */
    async getListens(user, { count = 10, minTs } = {}) {
      const body = await call(`${userPath(user)}/listens`, {
        query: { count: Math.min(count, MAX_LISTENS_COUNT), min_ts: minTs },
      });
      const payload = body?.payload ?? {};
      const listens = Array.isArray(payload.listens) ? payload.listens : [];
      return {
        listens,
        count: Number.isInteger(payload.count) ? payload.count : listens.length,
        latestTs: Number.isInteger(payload.latest_listen_ts) ? payload.latest_listen_ts : null,
        userName: typeof listens[0]?.user_name === 'string' ? listens[0].user_name : '',
      };
    },

    /**
     * @description The number of listens of a user since the account was created.
     * @param {string} user - The username.
     * @returns {Promise<number|null>} The count.
     */
    async getListenCount(user) {
      const body = await call(`${userPath(user)}/listen-count`);
      const count = body?.payload?.count;
      return Number.isInteger(count) && count >= 0 ? count : null;
    },

    /**
     * @description The latest tracks a user loved, with their metadata.
     * @param {string} user - The username.
     * @param {number} [count] - How many.
     * @returns {Promise<object[]>} The raw feedback, newest first.
     */
    async getLovedTracks(user, count = 5) {
      const body = await call(`/feedback/user/${encodeURIComponent(user)}/get-feedback`, {
        query: { score: 1, count, metadata: 'true' },
      });
      return Array.isArray(body?.feedback) ? body.feedback : [];
    },

    /**
     * @description The feedback of a user on given recordings.
     * @param {string} user - The username.
     * @param {object} ids - `{ mbids: string[], msids: string[] }`.
     * @returns {Promise<object[]>} The raw feedback (score 1 loved, -1 hated, 0 none).
     */
    async getFeedbackFor(user, { mbids = [], msids = [] }) {
      if (mbids.length === 0 && msids.length === 0) {
        return [];
      }
      const body = await call(
        `/feedback/user/${encodeURIComponent(user)}/get-feedback-for-recordings`,
        { query: { recording_mbids: mbids.join(','), recording_msids: msids.join(',') } },
      );
      return Array.isArray(body?.feedback) ? body.feedback : [];
    },

    /**
     * @description A chart of a user over a range.
     * @param {string} user - The username.
     * @param {string} kind - 'artists' | 'albums' | 'tracks'.
     * @param {string} range - week | month | quarter | half_yearly | year | all_time
     * | this_week | this_month | this_year.
     * @param {number} count - How many entries.
     * @returns {Promise<object[]|null>} The raw entries, best first; null when
     * ListenBrainz has not computed them yet (204).
     */
    async getTop(user, kind, range, count) {
      const [endpoint, list] = STAT_KINDS[kind] ?? STAT_KINDS.artists;
      const body = await call(`/stats/user/${encodeURIComponent(user)}/${endpoint}`, {
        query: { range, count },
      });
      if (body === null) {
        return null;
      }
      const entries = body?.payload?.[list];
      return Array.isArray(entries) ? entries : [];
    },

    /**
     * @description Check a user token.
     * @param {string} token - The token.
     * @returns {Promise<{ valid: boolean, userName: string }>} Whose token it is.
     */
    async validateToken(token) {
      const body = await call('/validate-token', { token });
      return {
        valid: body?.valid === true,
        userName: typeof body?.user_name === 'string' ? body.user_name : '',
      };
    },

    /**
     * @description Find the MusicBrainz recording of an artist and a title.
     * @param {object} options - Options.
     * @param {string} options.artist - The artist.
     * @param {string} options.track - The title.
     * @param {string} options.token - The user token (the lookup needs one).
     * @returns {Promise<{ mbid: string, artist: string, track: string }|null>}
     * The recording, null when ListenBrainz knows none.
     */
    async lookupRecording({ artist, track, token }) {
      const body = await call('/metadata/lookup/', {
        query: { artist_name: artist, recording_name: track },
        token,
      });
      if (typeof body?.recording_mbid !== 'string' || body.recording_mbid === '') {
        return null;
      }
      return {
        mbid: body.recording_mbid,
        artist: typeof body.artist_credit_name === 'string' ? body.artist_credit_name : artist,
        track: typeof body.recording_name === 'string' ? body.recording_name : track,
      };
    },

    /**
     * @description Love (score 1) or unlove (score 0) a recording.
     * @param {object} options - Options.
     * @param {string} options.token - The user token.
     * @param {string} [options.mbid] - The MusicBrainz recording id.
     * @param {string} [options.msid] - The ListenBrainz id of an unmapped listen.
     * @param {number} options.score - 1 or 0.
     * @returns {Promise<void>}
     */
    async setFeedback({ token, mbid, msid, score }) {
      const json = { score };
      if (mbid) {
        json.recording_mbid = mbid;
      } else {
        json.recording_msid = msid;
      }
      await call('/feedback/recording-feedback', { token, json });
    },

    /**
     * @description Download a cover and check it is something the core serves.
     * @param {string} url - The image URL (built by images.js only).
     * @param {object} [options] - Options.
     * @param {number} [options.timeoutMs] - How long to wait: the Internet
     * Archive behind the Cover Art Archive can take 20 seconds.
     * @returns {Promise<string>} The raw base64.
     */
    async fetchImage(url, { timeoutMs = COVER_TIMEOUT_MS } = {}) {
      let response;
      try {
        response = await fetchImpl(url, {
          headers: { 'User-Agent': getUserAgent() },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        throw new ListenBrainzError(`Cover failed: ${err.message}`);
      }
      if (!response.ok) {
        throw new ListenBrainzError(`Cover: HTTP ${response.status}`, {
          kind: kindOfStatus(response.status),
          status: response.status,
        });
      }
      if (response.url && !isCoverHost(response.url)) {
        throw new ListenBrainzError('Cover redirected outside the Cover Art Archive');
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > MAX_IMAGE_BYTES) {
        throw new ListenBrainzError(`Cover too large (${buffer.length} bytes)`);
      }
      if (imageType(buffer) === null) {
        throw new ListenBrainzError('Cover is not a PNG, JPEG or WebP');
      }
      return buffer.toString('base64');
    },
  };
}

export {
  API_URL,
  ERROR_KINDS,
  MAX_LISTENS_COUNT,
  ListenBrainzError,
  kindOfStatus,
  buildUserAgent,
  imageType,
  isCoverHost,
  createListenBrainzClient,
};

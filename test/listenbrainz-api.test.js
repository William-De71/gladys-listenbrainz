import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createListenBrainzClient,
  buildUserAgent,
  imageType,
  isCoverHost,
  kindOfStatus,
  ERROR_KINDS,
  API_URL,
} from '../src/listenbrainz-api.js';

/**
 * @description A fake answer.
 * @param {number} status - The HTTP status.
 * @param {unknown} body - The body (an object is sent as JSON, a string as HTML).
 * @param {object} [headers] - Extra headers.
 * @returns {object} The response.
 */
function answer(status, body, headers = {}) {
  const all = new Map(
    Object.entries({
      'content-type': typeof body === 'string' ? 'text/html' : 'application/json',
      ...headers,
    }),
  );
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (name) => all.get(name.toLowerCase()) ?? null },
    json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  };
}

/**
 * @description A client on a scripted fetch.
 * @param {Array<object|Function>} script - The answers, in order.
 * @returns {object} `{ client, requests, sleeps }`.
 */
function setup(script) {
  const requests = [];
  const sleeps = [];
  let clock = 0;
  const client = createListenBrainzClient({
    getUserAgent: () => 'gladys-listenbrainz/test',
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      const next = script.shift();
      if (typeof next === 'function') {
        return next(url, init);
      }
      return next;
    },
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    now: () => clock,
  });
  return { client, requests, sleeps };
}

test('reads playing-now, nothing when nothing plays', async () => {
  const { client, requests } = setup([
    answer(200, { payload: { count: 1, listens: [{ track_metadata: { track_name: 'A' } }] } }),
    answer(200, { payload: { count: 0, listens: [], playing_now: true } }),
  ]);
  assert.equal((await client.getPlayingNow('Mr Monkey')).track_metadata.track_name, 'A');
  assert.equal(await client.getPlayingNow('rob'), null);
  assert.equal(requests[0].url, `${API_URL}/user/Mr%20Monkey/playing-now`);
  assert.equal(requests[0].init.headers['User-Agent'], 'gladys-listenbrainz/test');
  assert.equal(requests[0].init.headers.Authorization, undefined, 'reads are anonymous');
});

test('reads listens with their count, newest time and canonical name', async () => {
  const { client, requests } = setup([
    answer(200, {
      payload: { count: 2, latest_listen_ts: 1700, listens: [{ user_name: 'Rob' }, {}] },
    }),
  ]);
  assert.deepEqual(await client.getListens('rob', { count: 5000, minTs: 1600 }), {
    listens: [{ user_name: 'Rob' }, {}],
    count: 2,
    latestTs: 1700,
    userName: 'Rob',
  });
  assert.equal(requests[0].url, `${API_URL}/user/rob/listens?count=1000&min_ts=1600`);
});

test('a 204 statistics answer means "not computed yet"', async () => {
  const { client, requests } = setup([
    answer(204, null),
    answer(200, { payload: { releases: [{ release_name: 'X' }] } }),
  ]);
  assert.equal(await client.getTop('rob', 'artists', 'week', 3), null);
  assert.deepEqual(await client.getTop('rob', 'albums', 'all_time', 3), [{ release_name: 'X' }]);
  assert.equal(requests[1].url, `${API_URL}/stats/user/rob/releases?range=all_time&count=3`);
});

test('reads the feedback, skipping the call without ids', async () => {
  const { client, requests } = setup([
    answer(200, { feedback: [{ score: 1 }] }),
    answer(200, { feedback: [{ score: 1, recording_mbid: 'a' }] }),
  ]);
  assert.deepEqual(await client.getLovedTracks('rob', 5), [{ score: 1 }]);
  assert.match(requests[0].url, /get-feedback\?score=1&count=5&metadata=true$/);
  assert.deepEqual(await client.getFeedbackFor('rob', {}), []);
  assert.equal(requests.length, 1);
  await client.getFeedbackFor('rob', { mbids: ['a', 'b'], msids: [] });
  assert.match(requests[1].url, /get-feedback-for-recordings\?recording_mbids=a%2Cb$/);
});

test('an unknown user is not_found, a bad token unauthorized, neither retried', async () => {
  const { client, requests } = setup([
    answer(404, { code: 404, error: 'Cannot find user: x' }),
    answer(401, { code: 401, error: 'Invalid authorization token.' }),
  ]);
  await assert.rejects(client.getListenCount('x'), (err) => {
    assert.equal(err.kind, ERROR_KINDS.NOT_FOUND);
    assert.match(err.message, /Cannot find user/);
    return true;
  });
  await assert.rejects(
    client.setFeedback({ token: 't', mbid: 'm', score: 1 }),
    (err) => err.kind === ERROR_KINDS.UNAUTHORIZED,
  );
  assert.equal(requests.length, 2);
});

test('the HTML bot check and a 5xx are transient: retried once', async () => {
  const { client, requests, sleeps } = setup([
    answer(200, '<!DOCTYPE html><title>Verifying your browser</title>'),
    answer(200, { payload: { count: 3 } }),
    answer(503, 'down'),
    answer(502, 'down'),
  ]);
  assert.equal(await client.getListenCount('rob'), 3);
  assert.equal(requests.length, 2);
  assert.equal(sleeps.length, 1);
  await assert.rejects(client.getListenCount('rob'), (err) => {
    assert.equal(err.kind, ERROR_KINDS.UNAVAILABLE);
    assert.equal(err.status, 502);
    return true;
  });
});

test('a network failure is unavailable', async () => {
  const fail = () => {
    throw new Error('ECONNRESET');
  };
  const { client } = setup([fail, fail]);
  await assert.rejects(client.getListenCount('rob'), (err) => err.kind === ERROR_KINDS.UNAVAILABLE);
});

test('waits for the rate limit window: before running dry, and after a 429', async () => {
  const { client, sleeps } = setup([
    answer(
      200,
      { payload: { count: 1 } },
      { 'x-ratelimit-remaining': '1', 'x-ratelimit-reset-in': '4' },
    ),
    answer(
      200,
      { payload: { count: 2 } },
      { 'x-ratelimit-remaining': '29', 'x-ratelimit-reset-in': '10' },
    ),
    answer(429, { code: 429, error: 'rate limited' }, { 'x-ratelimit-reset-in': '3' }),
    answer(200, { payload: { count: 3 } }),
  ]);
  await client.getListenCount('rob');
  assert.equal(await client.getListenCount('rob'), 2);
  assert.deepEqual(sleeps, [4000]);
  assert.equal(await client.getListenCount('rob'), 3);
  assert.deepEqual(sleeps, [4000, 3000]);
});

test('authenticated calls: the token header, a JSON POST for the feedback', async () => {
  const { client, requests } = setup([
    answer(200, { code: 200, message: 'Token valid.', valid: true, user_name: 'rob' }),
    answer(200, { status: 'ok' }),
    answer(200, { status: 'ok' }),
  ]);
  assert.deepEqual(await client.validateToken('tok'), { valid: true, userName: 'rob' });
  assert.equal(requests[0].init.headers.Authorization, 'Token tok');
  await client.setFeedback({ token: 'tok', mbid: 'm1', msid: 's1', score: 1 });
  assert.equal(requests[1].init.method, 'POST');
  assert.equal(requests[1].url, `${API_URL}/feedback/recording-feedback`);
  assert.deepEqual(JSON.parse(requests[1].init.body), { score: 1, recording_mbid: 'm1' });
  await client.setFeedback({ token: 'tok', msid: 's1', score: 0 });
  assert.deepEqual(JSON.parse(requests[2].init.body), { score: 0, recording_msid: 's1' });
});

test('looks a recording up, null when ListenBrainz knows none', async () => {
  const { client, requests } = setup([
    answer(200, {
      recording_mbid: 'm1',
      artist_credit_name: 'Röyksopp',
      recording_name: 'Some Resolve',
    }),
    answer(200, {}),
  ]);
  assert.deepEqual(
    await client.lookupRecording({ artist: 'royksopp', track: 'some resolve', token: 'tok' }),
    { mbid: 'm1', artist: 'Röyksopp', track: 'Some Resolve' },
  );
  assert.match(
    requests[0].url,
    /metadata\/lookup\/\?artist_name=royksopp&recording_name=some\+resolve$/,
  );
  assert.equal(await client.lookupRecording({ artist: 'a', track: 'b', token: 'tok' }), null);
});

test('downloads a cover only from the Cover Art Archive, as an image', async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const image = (url, bytes = jpeg) => ({
    ok: true,
    status: 200,
    url,
    arrayBuffer: async () => bytes,
  });
  const { client } = setup([
    image('https://ia800.us.archive.org/x_thumb250.jpg'),
    image('https://evil.example.com/x.jpg'),
    image('https://coverartarchive.org/x.jpg', Buffer.from('GIF89a')),
  ]);
  assert.equal(await client.fetchImage('https://coverartarchive.org/x'), jpeg.toString('base64'));
  await assert.rejects(client.fetchImage('https://coverartarchive.org/x'), /outside/);
  await assert.rejects(client.fetchImage('https://coverartarchive.org/x'), /not a PNG/);
});

test('small helpers', () => {
  assert.equal(
    buildUserAgent({ name: 'gladys-listenbrainz', version: '0.1.0', homepage: 'https://x' }),
    'gladys-listenbrainz/0.1.0 (+https://x)',
  );
  assert.equal(buildUserAgent({ name: 'a', version: '1' }), 'a/1');
  assert.equal(imageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])), 'png');
  assert.equal(imageType(Buffer.from('RIFF0000WEBP')), 'webp');
  assert.equal(imageType(Buffer.from('nope')), null);
  assert.equal(isCoverHost('https://archive.org/download/x'), true);
  assert.equal(isCoverHost('https://notarchive.org/x'), false);
  assert.equal(isCoverHost('http://coverartarchive.org/x'), false);
  assert.equal(isCoverHost('not a url'), false);
  assert.equal(kindOfStatus(400), ERROR_KINDS.BAD_REQUEST);
  assert.equal(kindOfStatus(403), ERROR_KINDS.UNAUTHORIZED);
  assert.equal(kindOfStatus(500), ERROR_KINDS.UNAVAILABLE);
});

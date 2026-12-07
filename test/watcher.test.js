import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createWatcher, DETAILS_EVERY } from '../src/watcher.js';
import { ListenBrainzError, ERROR_KINDS } from '../src/listenbrainz-api.js';
import { SCENE_TRIGGERS } from '../src/tracker.js';
import { rawListen, rawLoved, NOW, RECORDING, silent } from './helpers/fixtures.js';

const MIN = 60000;

/**
 * @description A fake ListenBrainz client whose answers the test changes.
 * @returns {object} The client: set `playing`, `latestTs`, `today`, `loved`,
 * `feedback`, `fail`, `failLoved`.
 */
function fakeListenBrainz() {
  const client = {
    playing: null,
    latestTs: 1000,
    today: 5,
    total: 1000,
    loved: [],
    feedback: [{ recording_mbid: RECORDING, score: 1 }],
    fail: null,
    failLoved: false,
    calls: [],
    async getPlayingNow(user) {
      client.calls.push(['playing', user]);
      if (client.fail) {
        throw client.fail;
      }
      return client.playing ? rawListen({ name: client.playing, nowPlaying: true }) : null;
    },
    async getListens(user, options) {
      client.calls.push(['listens', user, options]);
      if (client.fail) {
        throw client.fail;
      }
      if (options.minTs) {
        return { listens: [], count: client.today, latestTs: client.latestTs, userName: 'Rob' };
      }
      return {
        listens: [rawListen({ name: 'Old', playedAt: NOW - 60 * MIN, msid: 'm-old' })],
        count: 1,
        latestTs: client.latestTs,
        userName: 'Rob',
      };
    },
    async getListenCount(user) {
      client.calls.push(['count', user]);
      return client.total;
    },
    async getLovedTracks(user) {
      client.calls.push(['loved', user]);
      if (client.failLoved) {
        throw new ListenBrainzError('down');
      }
      return client.loved;
    },
    async getFeedbackFor(user, ids) {
      client.calls.push(['feedback', user, ids]);
      return client.feedback;
    },
  };
  return client;
}

/**
 * @description A watcher on a fake client and a manual clock.
 * @param {object} listenbrainz - The client.
 * @param {string[]} usernames - The followed profiles.
 * @returns {object} `{ watcher, rounds, ends, tick }`.
 */
function setup(listenbrainz, usernames = ['rob']) {
  let clock = NOW;
  const rounds = [];
  const ends = [];
  const watcher = createWatcher({
    listenbrainz,
    getUsernames: () => usernames,
    getIntervalMs: () => 30000,
    onRound: (username, snapshot, info) => rounds.push({ username, snapshot, ...info }),
    onRoundEnd: (info) => ends.push(info),
    now: () => clock,
    logger: silent,
  });
  return {
    watcher,
    rounds,
    ends,
    tick: (ms = 30000) => {
      clock += ms;
    },
  };
}

const count = (client, kind) => client.calls.filter(([name]) => name === kind).length;

test('a round reads the profile and builds its snapshot', async () => {
  const client = fakeListenBrainz();
  client.playing = 'Now';
  const { watcher, rounds } = setup(client);
  await watcher.round();
  const { snapshot, changed, events } = rounds[0];
  assert.equal(changed, true);
  assert.deepEqual(events, []);
  assert.equal(snapshot.playing, true);
  assert.equal(snapshot.current.name, 'Now');
  assert.equal(snapshot.last.name, 'Old');
  assert.deepEqual(
    snapshot.tracks.map((track) => track.name),
    ['Now', 'Old'],
  );
  assert.equal(snapshot.today, 5);
  assert.equal(snapshot.total, 1000);
  assert.equal(snapshot.displayName, 'Rob');
  // The listen mapped to RECORDING is flagged loved by the feedback.
  assert.equal(snapshot.last.loved, true);
  // "today" starts at the local midnight, minus one second (min_ts is exclusive).
  const today = client.calls.find(([name, , options]) => name === 'listens' && options.minTs);
  assert.ok(today[2].minTs < NOW / 1000);
  assert.equal(today[2].count, 1000);
  assert.deepEqual(client.calls.find(([name]) => name === 'feedback')[2], {
    mbids: [RECORDING],
    msids: [],
  });
});

test('the counters are read again only when something moved', async () => {
  const client = fakeListenBrainz();
  const { watcher, tick } = setup(client);
  await watcher.round();
  assert.equal(count(client, 'count'), 1);
  tick();
  await watcher.round();
  assert.equal(count(client, 'count'), 1, 'nothing moved: three calls only');
  client.latestTs = 2000;
  client.today = 6;
  tick();
  await watcher.round();
  assert.equal(count(client, 'count'), 2, 'a new listen');
  assert.equal(watcher.peek('rob').today, 6);
  for (let i = 0; i < DETAILS_EVERY; i += 1) {
    tick();
    await watcher.round();
  }
  assert.equal(count(client, 'count'), 3, 'and every few rounds anyway');
});

test('rounds turn into scene events, and nothing changes nothing', async () => {
  const client = fakeListenBrainz();
  const { watcher, rounds, tick } = setup(client);
  await watcher.round();
  client.playing = 'A';
  tick();
  await watcher.round();
  assert.deepEqual(
    rounds[1].events.map((event) => event.key),
    [SCENE_TRIGGERS.LISTENING_STARTED, SCENE_TRIGGERS.TRACK_STARTED],
  );
  tick();
  await watcher.round();
  assert.deepEqual(rounds[2].events, []);
  assert.equal(rounds[2].changed, false);
  client.playing = null;
  tick();
  await watcher.round();
  tick();
  await watcher.round();
  assert.deepEqual(
    rounds[4].events.map((event) => event.key),
    [SCENE_TRIGGERS.LISTENING_STOPPED],
  );
  assert.equal(rounds[4].snapshot.playing, false);
});

test('a new love fires track_loved and reads the loved flags again', async () => {
  const client = fakeListenBrainz();
  client.loved = [rawLoved({ lovedAt: NOW - MIN })];
  const { watcher, rounds, tick } = setup(client);
  await watcher.round();
  client.loved = [rawLoved({ name: 'New', lovedAt: NOW + MIN }), ...client.loved];
  tick();
  await watcher.round();
  assert.deepEqual(
    rounds[1].events.map((event) => [event.key, event.track.name]),
    [[SCENE_TRIGGERS.TRACK_LOVED, 'New']],
  );
  assert.equal(count(client, 'feedback'), 2);
});

test('a failed loved-tracks read costs nothing else', async () => {
  const client = fakeListenBrainz();
  client.failLoved = true;
  const { watcher, rounds, ends } = setup(client);
  await watcher.round();
  assert.equal(rounds.length, 1);
  assert.deepEqual(ends[0].errors, []);
});

test('a failed profile is reported at the end of the round', async () => {
  const client = fakeListenBrainz();
  client.fail = new ListenBrainzError('gone', { kind: ERROR_KINDS.NOT_FOUND, status: 404 });
  const { watcher, rounds, ends } = setup(client);
  await watcher.round();
  assert.equal(rounds.length, 0);
  assert.equal(ends[0].errors.length, 1);
  assert.equal(ends[0].errors[0].kind, ERROR_KINDS.NOT_FOUND);
});

test('failed counters keep the previous values and are tried again next round', async () => {
  const client = fakeListenBrainz();
  const { watcher, tick } = setup(client);
  await watcher.round();
  client.getListenCount = async () => {
    throw new ListenBrainzError('down');
  };
  client.latestTs = 3000;
  tick();
  await watcher.round();
  assert.equal(watcher.peek('rob').total, 1000);
  let asked = 0;
  client.getListenCount = async () => {
    asked += 1;
    return 1001;
  };
  tick();
  await watcher.round();
  assert.equal(asked, 1);
  assert.equal(watcher.peek('rob').total, 1001);
});

test('get reuses a fresh snapshot and reads a stale one', async () => {
  const client = fakeListenBrainz();
  const { watcher, tick } = setup(client);
  await watcher.get('rob', 20000);
  const calls = client.calls.length;
  tick(10000);
  await watcher.get('rob', 20000);
  assert.equal(client.calls.length, calls);
  tick(30000);
  await watcher.get('rob', 20000);
  assert.ok(client.calls.length > calls);
});

test('concurrent reads of a profile share one request', async () => {
  const client = fakeListenBrainz();
  const { watcher } = setup(client);
  await Promise.all([watcher.refresh('rob'), watcher.refresh('ROB')]);
  assert.equal(count(client, 'playing'), 1);
});

test('profiles no longer followed are forgotten', async () => {
  const client = fakeListenBrainz();
  const usernames = ['rob', 'bob'];
  const { watcher } = setup(client, usernames);
  await watcher.round();
  assert.ok(watcher.peek('bob'));
  usernames.pop();
  watcher.prune();
  assert.equal(watcher.peek('bob'), null);
  assert.ok(watcher.peek('rob'));
});

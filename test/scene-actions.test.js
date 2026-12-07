import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildNowPlayingOutputs, buildStatsOutputs, loveTarget } from '../src/scene-actions.js';
import { readListen } from '../src/tracks.js';
import { rawListen, NOW, RECORDING } from './helpers/fixtures.js';

const playing = {
  ...readListen(rawListen({ nowPlaying: true }), { nowPlaying: true }),
  loved: true,
};
const played = readListen(rawListen({ name: 'Digital Love', playedAt: NOW, msid: 'msid-1' }));

const snapshot = (extra) => ({
  username: 'rob',
  playing: false,
  current: null,
  last: played,
  today: 3,
  total: 999,
  ...extra,
});

test('what is playing: while playing', () => {
  const outputs = buildNowPlayingOutputs(snapshot({ playing: true, current: playing }), 'fr');
  assert.deepEqual(outputs, {
    user_name: 'rob',
    playing: true,
    artist: 'Daft Punk',
    track: 'One More Time',
    album: 'Discovery',
    loved: true,
    url: playing.url,
    played_at: '',
    summary: 'rob écoute Daft Punk – One More Time.',
  });
});

test('what is playing: stopped, the last track with its time', () => {
  const outputs = buildNowPlayingOutputs(snapshot(), 'en');
  assert.equal(outputs.playing, false);
  assert.equal(outputs.track, 'Digital Love');
  assert.notEqual(outputs.played_at, '');
  assert.equal(outputs.summary, 'rob is not listening; last track: Daft Punk – Digital Love.');
});

test('what is playing: nothing yet', () => {
  const outputs = buildNowPlayingOutputs(snapshot({ last: null }), 'en');
  assert.equal(outputs.artist, '');
  assert.equal(outputs.summary, 'rob has no track yet.');
});

test('statistics', () => {
  const outputs = buildStatsOutputs({
    snapshot: snapshot(),
    topArtist: { name: 'Daft Punk', playcount: 42 },
    topAlbum: { name: 'Discovery', artist: 'Daft Punk' },
    topTrack: { name: 'One More Time', artist: 'Daft Punk' },
    period: 'week',
    language: 'fr',
  });
  assert.deepEqual(outputs, {
    user_name: 'rob',
    listens_today: 3,
    listens_total: 999,
    top_artist: 'Daft Punk',
    top_artist_plays: 42,
    top_album: 'Daft Punk – Discovery',
    top_track: 'Daft Punk – One More Time',
    summary:
      'rob : 3 écoutes aujourd’hui, 999 au total. Artiste préféré (semaine dernière) : Daft Punk.',
  });
});

test('statistics without charts nor counters', () => {
  const outputs = buildStatsOutputs({
    snapshot: snapshot({ today: null, total: null }),
    topArtist: null,
    topAlbum: null,
    topTrack: null,
    period: 'all_time',
    language: 'en',
  });
  assert.equal(outputs.listens_today, null);
  assert.equal(outputs.top_artist, '');
  assert.match(outputs.summary, /\? listens today/);
});

test('love target: the fields, else the current or last track', () => {
  assert.deepEqual(loveTarget({ artist: ' Air ', track: ' Sexy Boy ' }, null), {
    artist: 'Air',
    track: 'Sexy Boy',
    mbid: '',
    msid: '',
  });
  // A track playing now is not mapped: no id, it will be looked up.
  assert.deepEqual(loveTarget({ artist: 'Air', track: '' }, snapshot({ current: playing })), {
    artist: 'Daft Punk',
    track: 'One More Time',
    mbid: '',
    msid: '',
  });
  assert.deepEqual(loveTarget({}, snapshot()), {
    artist: 'Daft Punk',
    track: 'Digital Love',
    mbid: RECORDING,
    msid: 'msid-1',
  });
  assert.equal(loveTarget({}, snapshot({ last: null })), null);
  assert.equal(loveTarget({}, null), null);
});

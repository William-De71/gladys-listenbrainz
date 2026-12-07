import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  readCount,
  readListen,
  readFeedback,
  readStat,
  musicbrainzUrl,
  trackKey,
  trackLabel,
} from '../src/tracks.js';
import { coverUrl, imageKeyFromUrl, imageUrlFromKey, isMbid } from '../src/images.js';
import { rawListen, rawLoved, NOW, COVER, RELEASE, RECORDING } from './helpers/fixtures.js';

test('reads counts, refusing what is not one', () => {
  assert.equal(readCount(12), 12);
  assert.equal(readCount('12'), 12);
  assert.equal(readCount(-1), null);
  assert.equal(readCount(1.5), null);
  assert.equal(readCount(null), null);
  assert.equal(readCount(''), null);
});

test('reads a mapped listen: texts, ids, cover, link, time', () => {
  const track = readListen(rawListen({ playedAt: NOW, msid: 'abc' }));
  assert.deepEqual(track, {
    artist: 'Daft Punk',
    name: 'One More Time',
    album: 'Discovery',
    mbid: RECORDING,
    url: `https://musicbrainz.org/recording/${RECORDING}`,
    image: COVER,
    msid: 'abc',
    nowPlaying: false,
    playedAt: NOW,
    loved: null,
  });
});

test('reads a track playing now: no time, no mapping, the release sent by the player', () => {
  const raw = rawListen({ nowPlaying: true });
  raw.track_metadata.additional_info.release_mbid = RELEASE.toUpperCase();
  raw.track_metadata.additional_info.recording_mbid = RECORDING;
  const track = readListen(raw, { nowPlaying: true });
  assert.equal(track.nowPlaying, true);
  assert.equal(track.playedAt, null);
  assert.equal(track.mbid, RECORDING);
  assert.equal(track.image, `https://coverartarchive.org/release/${RELEASE}/front-250.jpg`);
});

test('reads an unmapped listen without inventing anything', () => {
  const track = readListen(rawListen({ mapped: false, msid: 'm1' }));
  assert.equal(track.mbid, '');
  assert.equal(track.url, '');
  assert.equal(track.image, null);
  assert.equal(track.msid, 'm1');
  assert.equal(readListen(undefined).artist, '');
});

test('reads a loved track: the love date and its recording', () => {
  const loved = readFeedback(rawLoved({ lovedAt: NOW, recording: RECORDING }));
  assert.equal(loved.loved, true);
  assert.equal(loved.playedAt, NOW);
  assert.equal(loved.mbid, RECORDING);
  assert.equal(loved.artist, 'Daft Punk');
  const bare = readFeedback({ created: 1, recording_mbid: RECORDING, track_metadata: null });
  assert.equal(bare.url, `https://musicbrainz.org/recording/${RECORDING}`);
  assert.equal(bare.artist, '');
});

test('reads the three kinds of statistics', () => {
  assert.deepEqual(
    readStat({ artist_name: 'Wax Tailor', artist_mbid: RECORDING, listen_count: 42 }, 'artists'),
    {
      name: 'Wax Tailor',
      artist: '',
      album: '',
      image: null,
      url: `https://musicbrainz.org/artist/${RECORDING}`,
      playcount: 42,
    },
  );
  const album = readStat(
    {
      release_name: 'Discovery',
      artist_name: 'Daft Punk',
      release_mbid: RELEASE,
      caa_release_mbid: RELEASE,
      caa_id: 32916450708,
      listen_count: 7,
    },
    'albums',
  );
  assert.equal(album.name, 'Discovery');
  assert.equal(album.artist, 'Daft Punk');
  assert.equal(album.image, COVER);
  assert.equal(album.url, `https://musicbrainz.org/release/${RELEASE}`);
  const track = readStat(
    {
      track_name: 'Aerodynamic',
      artist_name: 'Daft Punk',
      release_name: 'Discovery',
      listen_count: 3,
    },
    'tracks',
  );
  assert.equal(track.name, 'Aerodynamic');
  assert.equal(track.album, 'Discovery');
  assert.equal(track.image, null);
  assert.equal(track.url, '');
});

test('identifies and labels a track', () => {
  const a = { artist: 'Daft Punk', name: 'One More Time', album: 'Discovery' };
  assert.equal(trackKey(a), trackKey({ ...a, artist: 'DAFT PUNK' }));
  assert.notEqual(trackKey(a), trackKey({ ...a, album: 'Alive 2007' }));
  assert.equal(trackKey(null), '');
  assert.equal(trackLabel(a), 'Daft Punk – One More Time');
  assert.equal(trackLabel(null), '');
  assert.equal(musicbrainzUrl('artist', 'nope'), '');
});

test('turns a cover into a key and back', () => {
  assert.equal(isMbid(RELEASE), true);
  for (const id of [32916450708, '123', undefined]) {
    const url = coverUrl(RELEASE, id);
    const key = imageKeyFromUrl(url);
    assert.match(key, /^[a-z0-9][a-z0-9-]{0,63}$/);
    assert.equal(imageUrlFromKey(key), url);
  }
  assert.equal(coverUrl('nope', 1), null);
});

test('gives no key to foreign URLs, and rebuilds no URL from a key it never produced', () => {
  assert.equal(imageKeyFromUrl(`https://example.com/release/${RELEASE}/front-250.jpg`), null);
  assert.equal(
    imageKeyFromUrl(`https://coverartarchive.org/release/${RELEASE}/front-500.jpg`),
    null,
  );
  assert.equal(
    imageKeyFromUrl(`https://coverartarchive.org/release/${RELEASE}/../x-250.jpg`),
    null,
  );
  assert.equal(imageKeyFromUrl(null), null);
  assert.equal(imageUrlFromKey('lf-0123456789abcdef0123456789abcdef-jpg'), null);
  assert.equal(imageUrlFromKey('caa-0123-front'), null);
  assert.equal(imageUrlFromKey('caa-0123456789abcdef0123456789abcdef-x'), null);
});

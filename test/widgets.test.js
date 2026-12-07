import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import {
  buildNowPlayingWidget,
  buildRecentTracksWidget,
  buildTopWidget,
  readTopSettings,
  messageContent,
  WIDGET_ACTIONS,
  TTL_SECONDS,
} from '../src/widgets.js';
import { readListen, readStat } from '../src/tracks.js';
import { imageKeyFromUrl } from '../src/images.js';
import { rawListen, NOW, COVER, RELEASE } from './helpers/fixtures.js';

const MIN = 60000;

/**
 * @description A track as the watcher flags it.
 * @param {object} [options] - rawListen options, plus `loved`.
 * @returns {object} The track.
 */
function rawTrack({ loved = false, nowPlaying = false, image, ...options } = {}) {
  const track = readListen(rawListen({ ...options, nowPlaying }), { nowPlaying });
  return {
    ...track,
    loved,
    image: image === undefined ? (nowPlaying ? COVER : track.image) : image,
  };
}

/**
 * @description A snapshot as the watcher builds it.
 * @param {Array} tracks - The tracks, the one playing now first.
 * @param {object} [extra] - Overrides.
 * @returns {object} The snapshot.
 */
function snapshotOf(tracks, extra = {}) {
  const current = tracks.find((track) => track.nowPlaying) ?? null;
  const total = 1234;
  return {
    username: 'rob',
    fetchedAt: NOW,
    playing: Boolean(current),
    current,
    last: tracks.find((track) => !track.nowPlaying) ?? null,
    tracks,
    today: 12,
    total,
    ...extra,
  };
}

const types = (content) => content.components.map((component) => component.type);

test('now playing: cover, texts, tiles, status, love and link buttons', () => {
  const content = buildNowPlayingWidget({
    snapshot: snapshotOf([
      rawTrack({ nowPlaying: true }),
      rawTrack({ name: 'Digital Love', playedAt: NOW - 5 * MIN }),
    ]),
    language: 'fr',
    canLove: true,
    now: NOW,
  });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.deepEqual(types(content), [
    'image',
    'text',
    'text',
    'value',
    'value',
    'status',
    'button',
    'button',
  ]);
  assert.equal(content.ttl_seconds, TTL_SECONDS.playing);
  assert.equal(content.components[1].text, 'One More Time');
  assert.equal(content.components[2].text, 'Daft Punk · Discovery');
  assert.equal(content.components[5].items[0].value, 'En écoute');
  assert.deepEqual(content.components[6].action, {
    key: WIDGET_ACTIONS.LOVE,
    params: { artist: 'Daft Punk', track: 'One More Time', mbid: '', msid: '' },
  });
  // The link opens the profile on ListenBrainz.
  assert.equal(content.components[7].link.url, 'https://listenbrainz.org/user/rob/');
});

test('now playing: stopped shows the last track, when, and an unlove button when loved', () => {
  const content = buildNowPlayingWidget({
    snapshot: snapshotOf([rawTrack({ playedAt: NOW - 90 * MIN, loved: true })]),
    language: 'en',
    canLove: true,
    now: NOW,
  });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.ttl_seconds, TTL_SECONDS.stopped);
  const status = content.components.find((component) => component.type === 'status');
  assert.deepEqual(
    status.items.map((item) => item.value),
    ['Not listening', '1 h ago', 'Yes'],
  );
  const love = content.components.find((component) => component.action);
  assert.equal(love.action.key, WIDGET_ACTIONS.UNLOVE);
});

test('now playing: no love button for another profile, no image without a cover', () => {
  const content = buildNowPlayingWidget({
    snapshot: snapshotOf([rawTrack({ nowPlaying: true, image: null })]),
    language: 'en',
    canLove: false,
    now: NOW,
  });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.ok(!types(content).includes('image'));
  assert.ok(!content.components.some((component) => component.action));
});

test('now playing: a profile with no listen yet', () => {
  const content = buildNowPlayingWidget({
    snapshot: snapshotOf([], { today: 0, total: 0 }),
    language: 'fr',
    canLove: false,
    now: NOW,
  });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.match(content.components[0].text, /rien écouté/);
});

test('now playing: long titles stay within the bounds', () => {
  const content = buildNowPlayingWidget({
    snapshot: snapshotOf([
      rawTrack({ name: 'x'.repeat(200), album: 'y'.repeat(200), nowPlaying: true }),
    ]),
    language: 'en',
    canLove: false,
    now: NOW,
  });
  assert.deepEqual(validateWidgetContent(content), []);
});

test('recent tracks: list with covers, dates and badges', () => {
  const content = buildRecentTracksWidget({
    snapshot: snapshotOf([
      rawTrack({ name: 'Aerodynamic', nowPlaying: true }),
      rawTrack({ playedAt: NOW - 5 * MIN, loved: true }),
      rawTrack({ name: 'Digital Love', playedAt: NOW - 9 * MIN }),
    ]),
    language: 'fr',
    settings: { count: 2 },
  });
  assert.deepEqual(validateWidgetContent(content), []);
  const list = content.components[1];
  assert.equal(list.display, 'list');
  assert.equal(list.items.length, 2);
  assert.equal(list.items[0].badge.text, 'En cours');
  assert.equal(list.items[0].date, undefined);
  assert.equal(list.items[1].badge.text, '♥');
  assert.equal(
    list.items[1].date,
    new Date(Math.floor((NOW - 5 * MIN) / 1000) * 1000).toISOString(),
  );
  assert.equal(list.items[1].image, imageKeyFromUrl(COVER));
  assert.deepEqual(list.items[1].links, [
    { url: list.items[1].links[0].url, label: 'MusicBrainz' },
  ]);
  assert.match(list.items[1].links[0].url, /^https:\/\/musicbrainz\.org\/recording\//);
});

test('recent tracks: the count is bounded', () => {
  const raws = Array.from({ length: 10 }, (_, i) =>
    rawTrack({ name: `T${i}`, playedAt: NOW - i * MIN }),
  );
  const content = buildRecentTracksWidget({
    snapshot: snapshotOf(raws),
    language: 'en',
    settings: { count: 50 },
  });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[1].items.length, 8);
  const byDefault = buildRecentTracksWidget({ snapshot: snapshotOf(raws), language: 'en' });
  assert.equal(byDefault.components[1].items.length, 5);
});

test('top charts: settings defaults and bounds', () => {
  assert.deepEqual(readTopSettings(), { kind: 'artists', period: 'this_week', count: 6 });
  assert.deepEqual(readTopSettings({ kind: 'albums', period: 'all_time', count: 50 }), {
    kind: 'albums',
    period: 'all_time',
    count: 12,
  });
  assert.equal(readTopSettings({ kind: 'tracks', count: 12 }).count, 8);
  assert.equal(readTopSettings({ kind: 'nope', period: 'nope' }).kind, 'artists');
});

test('top charts: albums as a cover grid', () => {
  const entries = Array.from({ length: 12 }, (_, i) =>
    readStat(
      {
        release_name: `Album ${i}`,
        listen_count: 1000 - i,
        artist_name: 'Daft Punk',
        release_mbid: RELEASE,
        caa_release_mbid: RELEASE,
        caa_id: 1000 + i,
      },
      'albums',
    ),
  );
  const content = buildTopWidget({
    username: 'rob',
    entries,
    kind: 'albums',
    period: 'month',
    language: 'fr',
  });
  assert.deepEqual(validateWidgetContent(content), []);
  const grid = content.components[1];
  assert.equal(grid.display, 'grid');
  assert.equal(grid.items.length, 12);
  assert.equal(grid.items[0].title, '1. Album 0');
  assert.equal(grid.items[0].subtitle, 'Daft Punk');
  assert.ok(grid.items[0].badge.text.endsWith('écoutes'));
  assert.equal(content.components[0].text, 'Top albums de rob · mois dernier');
  assert.match(grid.items[0].image, /^caa-/);
});

test('top charts: artists as a list, without pictures', () => {
  const entries = [readStat({ artist_name: 'Daft Punk', listen_count: 123456 }, 'artists')];
  const content = buildTopWidget({
    username: 'rob',
    entries,
    kind: 'artists',
    period: 'week',
    language: 'en',
  });
  assert.deepEqual(validateWidgetContent(content), []);
  const item = content.components[1].items[0];
  assert.equal(item.image, undefined);
  assert.equal(item.subtitle, undefined);
  assert.equal(item.badge.text, '123,456 plays');
});

test('top charts: an empty period, and statistics not computed yet', () => {
  const empty = buildTopWidget({
    username: 'rob',
    entries: [],
    kind: 'tracks',
    period: 'week',
    language: 'en',
  });
  assert.deepEqual(validateWidgetContent(empty), []);
  assert.match(empty.components[1].text, /Nothing to show/);
  const notReady = buildTopWidget({
    username: 'rob',
    entries: null,
    kind: 'tracks',
    period: 'this_week',
    language: 'fr',
  });
  assert.deepEqual(validateWidgetContent(notReady), []);
  assert.match(notReady.components[1].text, /pas encore calculé/);
});

test('a message content is valid', () => {
  assert.deepEqual(validateWidgetContent(messageContent('Hello')), []);
});

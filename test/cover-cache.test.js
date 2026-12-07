import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createCoverCache, MAX_ENTRIES, RETRY_AFTER_MS } from '../src/cover-cache.js';
import { silent } from './helpers/fixtures.js';

/**
 * @description A download whose answers the test releases by hand.
 * @returns {object} `{ download, calls, resolve, reject }`.
 */
function manualDownload() {
  const pending = new Map();
  const calls = [];
  return {
    calls,
    download: (key) =>
      new Promise((resolve, reject) => {
        calls.push(key);
        pending.set(key, { resolve, reject });
      }),
    resolve: (key) => pending.get(key).resolve(`img:${key}`),
    reject: (key) => pending.get(key).reject(new Error('502')),
  };
}

test('downloads a cover once, then serves it from memory', async () => {
  const source = manualDownload();
  const covers = createCoverCache({ download: source.download, logger: silent });
  const first = covers.get('a');
  const second = covers.get('a');
  source.resolve('a');
  assert.equal(await first, 'img:a');
  assert.equal(await second, 'img:a');
  assert.equal(await covers.get('a'), 'img:a');
  assert.deepEqual(source.calls, ['a']);
});

test('answers in time, and the slow download lands for the next request', async () => {
  const source = manualDownload();
  let release;
  const covers = createCoverCache({
    download: source.download,
    wait: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
    logger: silent,
  });
  const request = covers.get('slow');
  release();
  await assert.rejects(request, /still downloading/);
  source.resolve('slow');
  await new Promise(setImmediate);
  assert.equal(await covers.get('slow'), 'img:slow');
  assert.deepEqual(source.calls, ['slow']);
});

test('a failed cover is not tried again for a while', async () => {
  const source = manualDownload();
  let clock = 0;
  const covers = createCoverCache({ download: source.download, now: () => clock, logger: silent });
  const request = covers.get('gone');
  source.reject('gone');
  await assert.rejects(request, /502/);
  await assert.rejects(covers.get('gone'), /failed recently/);
  covers.prefetch(['gone']);
  assert.equal(source.calls.length, 1);
  clock += RETRY_AFTER_MS + 1;
  covers.get('gone').catch(() => {});
  assert.equal(source.calls.length, 2);
});

test('prefetches a few at a time, skipping what is known', async () => {
  const source = manualDownload();
  const covers = createCoverCache({ download: source.download, logger: silent });
  covers.prefetch(['a', 'b', 'c', null, 'a']);
  assert.deepEqual(source.calls, ['a', 'b']);
  source.resolve('a');
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.deepEqual(source.calls, ['a', 'b', 'c']);
  assert.equal(covers.size(), 1);
});

test('keeps a bounded number of covers', async () => {
  const covers = createCoverCache({ download: async (key) => key, logger: silent });
  for (let i = 0; i < MAX_ENTRIES + 5; i += 1) {
    await covers.get(`k${i}`);
  }
  assert.equal(covers.size(), MAX_ENTRIES);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeConfig,
  parseUsernames,
  readLanguage,
  sameUser,
  POLL_INTERVAL,
  MAX_USERS,
  AUTO_LANGUAGE,
} from '../src/config.js';

const TOKEN = '0A1B2C3D-4E5F-4071-8293-A4B5C6D7E8F9';

test('normalizes a complete config', () => {
  const config = normalizeConfig({
    usernames: 'rob, Mr Monkey',
    user_token: ` ${TOKEN} `,
    poll_interval: '60',
    language: 'de',
  });
  assert.deepEqual(config, {
    usernames: ['rob', 'Mr Monkey'],
    userToken: TOKEN.toLowerCase(),
    tokenMalformed: false,
    pollInterval: 60,
    language: 'de',
  });
});

test('defaults everything on an empty config', () => {
  assert.deepEqual(normalizeConfig(), {
    usernames: [],
    userToken: '',
    tokenMalformed: false,
    pollInterval: POLL_INTERVAL.default,
    language: AUTO_LANGUAGE,
  });
  assert.equal(normalizeConfig(null).pollInterval, POLL_INTERVAL.default);
});

test('flags a token that cannot be one, without using it', () => {
  const config = normalizeConfig({ user_token: 'not-a-token' });
  assert.equal(config.userToken, '');
  assert.equal(config.tokenMalformed, true);
});

test('bounds the poll interval', () => {
  assert.equal(normalizeConfig({ poll_interval: 1 }).pollInterval, POLL_INTERVAL.min);
  assert.equal(normalizeConfig({ poll_interval: 9999 }).pollInterval, POLL_INTERVAL.max);
  assert.equal(normalizeConfig({ poll_interval: '' }).pollInterval, POLL_INTERVAL.default);
  assert.equal(normalizeConfig({ poll_interval: 'abc' }).pollInterval, POLL_INTERVAL.default);
});

test('parses the usernames: separators, spaces inside, invalid names, duplicates, cap', () => {
  assert.deepEqual(parseUsernames('rob;  Bob\nMr   Monkey , ROB'), ['rob', 'Bob', 'Mr Monkey']);
  assert.deepEqual(parseUsernames('a/b, c?d, e#f, g%h, i:j, Élodie'), ['Élodie']);
  assert.deepEqual(parseUsernames('x'.repeat(65)), []);
  assert.deepEqual(parseUsernames('x'.repeat(64)), ['x'.repeat(64)]);
  assert.deepEqual(parseUsernames(undefined), []);
  const many = Array.from({ length: 15 }, (_, i) => `user${i}`).join(',');
  assert.equal(parseUsernames(many).length, MAX_USERS);
});

test('reads the language setting, automatic unless a known language', () => {
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.equal(normalizeConfig({ language }).language, language);
  }
  assert.equal(normalizeConfig({ language: 'auto' }).language, AUTO_LANGUAGE);
  assert.equal(normalizeConfig({ language: 'it' }).language, AUTO_LANGUAGE);
  assert.equal(normalizeConfig({}).language, AUTO_LANGUAGE);
});

test('reads the stored language', () => {
  assert.equal(readLanguage({ last_language: 'fr' }, 'en'), 'fr');
  assert.equal(readLanguage({ last_language: 'french' }, 'en'), 'en');
  assert.equal(readLanguage(undefined, 'en'), 'en');
});

test('compares usernames case-insensitively', () => {
  assert.equal(sameUser('Rob', 'rob'), true);
  assert.equal(sameUser('rob', 'bob'), false);
  assert.equal(sameUser('', 'rob'), false);
});

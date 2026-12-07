// -----------------------------------------------------------------------------
// Configuration of the ListenBrainz integration.
//
// Fields of the config_schema:
//   - `usernames`      the ListenBrainz profiles to follow, separated by commas
//                      (reading is public: no key, no account needed);
//   - `user_token`     the user token of the ListenBrainz account (copied from
//                      listenbrainz.org/settings) — optional, only needed to
//                      love / unlove tracks, and only for that account's own
//                      profile;
//   - `poll_interval`  how often the profiles are read, in seconds;
//   - `language`       language of the texts Gladys does not ask for in a
//                      language (device names, scene summaries): `auto`
//                      follows the language of the last widget request.
//
// Internal key, outside the config_schema (never shown in the UI):
//   - `last_language`  language of the last widget request, for the device
//                      names and the scene texts after a restart.
// -----------------------------------------------------------------------------

import { isLanguage } from './i18n.js';

const POLL_INTERVAL = { min: 15, max: 300, default: 30 };
const MAX_USERS = 10;
// MusicBrainz usernames are free text (spaces included) up to 64 characters.
// The separators of the field, and characters a URL path or an external id
// cannot carry safely, are refused.
const USERNAME_REGEX = /^[^\s,;/\\?#%:][^,;/\\?#%:]{0,62}[^\s,;/\\?#%:]$|^[^\s,;/\\?#%:]$/u;
const TOKEN_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTO_LANGUAGE = 'auto';

const INTERNAL_KEYS = {
  language: 'last_language',
};

/**
 * @description Read a bounded number field, falling back to its default.
 * @param {unknown} raw - The raw value (the form can send numbers as strings).
 * @param {{ min: number, max: number, default: number }} bounds - The bounds.
 * @returns {number} The value.
 * @example
 * readNumber('60', POLL_INTERVAL); // -> 60
 */
function readNumber(raw, bounds) {
  const value = Number(raw ?? bounds.default);
  if (raw === '' || !Number.isFinite(value)) {
    return bounds.default;
  }
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(value)));
}

/**
 * @description Read a trimmed string.
 * @param {unknown} raw - The raw value.
 * @returns {string} The string, '' when absent.
 * @example
 * readString(' abc '); // -> 'abc'
 */
function readString(raw) {
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * @description Parse the usernames field: separated by commas, semicolons or
 * new lines (a MusicBrainz name may contain spaces), invalid names dropped,
 * duplicates (case-insensitive, as on ListenBrainz) removed, capped.
 * @param {unknown} raw - The raw field.
 * @returns {string[]} The usernames, as typed.
 * @example
 * parseUsernames('rob, Mr Monkey;rob'); // -> ['rob', 'Mr Monkey']
 */
function parseUsernames(raw) {
  const seen = new Set();
  const names = [];
  readString(raw)
    .split(/[,;\n\r]+/)
    .map((name) => name.trim().replace(/\s+/g, ' '))
    .filter((name) => USERNAME_REGEX.test(name))
    .forEach((name) => {
      const key = name.toLowerCase();
      if (!seen.has(key) && names.length < MAX_USERS) {
        seen.add(key);
        names.push(name);
      }
    });
  return names;
}

/**
 * @description Normalize the raw config object from the host API.
 * @param {object} [rawConfig] - The raw config values.
 * @returns {{ usernames: string[], userToken: string, tokenMalformed: boolean,
 * pollInterval: number, language: string }} The config (poll interval in
 * seconds, language 'auto' or a language code).
 * @example
 * normalizeConfig({ usernames: 'rob' });
 */
function normalizeConfig(rawConfig = {}) {
  const config = rawConfig ?? {};
  const token = readString(config.user_token);
  return {
    usernames: parseUsernames(config.usernames),
    userToken: TOKEN_REGEX.test(token) ? token.toLowerCase() : '',
    tokenMalformed: token !== '' && !TOKEN_REGEX.test(token),
    pollInterval: readNumber(config.poll_interval, POLL_INTERVAL),
    language: isLanguage(config.language) ? config.language : AUTO_LANGUAGE,
  };
}

/**
 * @description Read the stored language of the last request.
 * @param {object} [rawConfig] - The raw config values.
 * @param {string} fallback - The language to keep when nothing valid is stored.
 * @returns {string} The language.
 * @example
 * readLanguage({ last_language: 'fr' }, 'en'); // -> 'fr'
 */
function readLanguage(rawConfig, fallback) {
  const language = (rawConfig ?? {})[INTERNAL_KEYS.language];
  return typeof language === 'string' && /^[a-z]{2}$/.test(language) ? language : fallback;
}

/**
 * @description Whether two usernames are the same account (ListenBrainz
 * usernames are case-insensitive).
 * @param {string} a - A username.
 * @param {string} b - Another one.
 * @returns {boolean} True when they match.
 * @example
 * sameUser('Rob', 'rob'); // -> true
 */
function sameUser(a, b) {
  return Boolean(a && b) && a.toLowerCase() === b.toLowerCase();
}

export {
  POLL_INTERVAL,
  AUTO_LANGUAGE,
  MAX_USERS,
  INTERNAL_KEYS,
  normalizeConfig,
  parseUsernames,
  readLanguage,
  sameUser,
};

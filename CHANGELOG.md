# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/). This file is generated at
each release from the Conventional Commits: do not edit it by hand.

## [0.1.1] - 2026-12-07

### Added

- One device per followed ListenBrainz profile (up to 10): listening or not, the current or last track, today's and total listens, and the now playing of Gladys 5.3 (title, artist, album, cover).
- Scene triggers: a new track (filter on the artist), listening started, listening stopped (with the length of the session and the number of tracks) and a track loved, each with a ready-made sentence.
- Scene actions: what a profile is listening to, the listening statistics (listens of the day and in total, top artist, album and track over a period), and love or unlove a track with the user token.
- Dashboard widgets: now playing with the cover and a Love button, the recent tracks, and the top artists, albums (cover grid) or tracks over a period.
- Cloud transport: the public ListenBrainz API, no key and no account to read a profile; the user token only to love tracks. Covers from the Cover Art Archive. Profiles read every 30 seconds by default, within the ListenBrainz rate limit.
- English, French, German and Spanish everywhere: settings, devices, widgets, scenes and documentation.

[0.1.1]: https://github.com/William-De71/gladys-listenbrainz/releases/tag/v0.1.1

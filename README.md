# Gladys ListenBrainz

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-listenbrainz?sort=semver)](https://github.com/William-De71/gladys-listenbrainz/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-listenbrainz/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-listenbrainz/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ListenBrainz for Gladys Assistant](cover.jpg)

External [Gladys Assistant](https://gladysassistant.com) integration for **ListenBrainz**: what you are listening
to, your listens, music-driven **scenes** and **dashboard widgets**, built on `@gladysassistant/integration-sdk`.

[ListenBrainz](https://listenbrainz.org/) is the free and open source listening history of the MetaBrainz
Foundation. Navidrome, Jellyfin, Plex, Pano Scrobbler, Web Scrobbler, Spotify (through the ListenBrainz connector)
and many more send it what you play: one integration covers them all. No API key and no subscription: profiles are
public.

![The "ListenBrainz now playing" widget (cover, today and total listens, Love button), next to "ListenBrainz recent tracks" (the latest tracks, the one playing now and the loved ones badged) and "ListenBrainz top charts" (top albums of the month as a cover grid), with a made-up profile and made-up covers — generated illustration, not a screenshot](docs/assets/widgets.en.png)

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community integration, not affiliated with or endorsed by the MetaBrainz Foundation.

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Installation](#installation)
- [Configuration](#configuration)
- [How it works](#how-it-works)
- [Development](#development)
- [Release and commit convention](#release-and-commit-convention)
- [Troubleshooting](#troubleshooting)
- [Contributing](#contributing)
- [License](#license)

## Features

### Devices

A device per followed profile (up to 10), offered on the Discover tab, all features read-only:

| Feature                     | Category / type                                 | Notes                                              |
| --------------------------- | ----------------------------------------------- | -------------------------------------------------- |
| Listening                   | `music` / `playback_state`                      | 1 while a track is playing                         |
| Current or last track       | `text` / `text`                                 | "Artist – Track", never emptied                    |
| Listens today               | `counter-sensor` / `integer`                    | since midnight in the Gladys time zone (`TZ`)      |
| Total listens               | `counter-sensor` / `integer`                    | unknown counters are omitted, never published as 0 |
| Title, Artist, Album, Cover | `music` / `title`, `artist`, `album`, `artwork` | Gladys 5.3 now playing, empty when nothing plays   |

The `music` features (`"music": {}`) come through `publishNowPlaying`, on changes only; the cover is served behind a
key by the SDK. No duration nor position, and no music box on the dashboard: a profile is not a player that obeys
play / pause.

External ids: `ext:<selector>:user:<lowercased username, [^a-z0-9._-] as "_">[:<feature>]` (MusicBrainz usernames
may hold spaces).

### Scene triggers

| Trigger             | Fires when…                                                      | Filters                               |
| ------------------- | ---------------------------------------------------------------- | ------------------------------------- |
| `track_started`     | a track that was not playing a reading ago is                    | profile (`source: "devices"`), artist |
| `listening_started` | something plays after nothing                                    | profile                               |
| `listening_stopped` | nothing played for two readings in a row (session length, count) | profile                               |
| `track_loved`       | a new track appears on top of the loved tracks                   | profile, artist                       |

The first reading after a start is a baseline (a session in progress does not replay). One `track_started` per
track change: the same track twice in a row is one event.

Example: **Listening started** (profile "rob") → dim the living room and power the amplifier on; **Listening
stopped** → power it off and send `{{triggerEvent.data.summary}}` ("rob stopped listening after 42 min (11
tracks).").

### Scene actions

`get_now_playing`, `get_stats` (today / total, top artist, album and track over a period), `love_track` and
`unlove_track` (account of the user token; empty fields = the current or last track, typed ones are looked up in
MusicBrainz).

Example: every evening at 22:00 → **ListenBrainz: listening statistics** → send a message with its `summary`
output.

### Dashboard widgets

| Widget          | Content                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| `now_playing`   | cover, title, artist · album, today / total tiles, status, Love/Unlove button, profile link |
| `recent_tracks` | card list (1–8) with covers, dates, "now" and "♥" badges, MusicBrainz links                 |
| `top_charts`    | top artists / albums (cover grid, up to 12) / tracks, this week to all time                 |

`now_playing` and `recent_tracks` are nudged (`requestWidgetRefresh`) on every change seen by the watcher, and
when a device is added.

Cover images come from the Cover Art Archive: the widget image key encodes the release MBID and the image id
(`caa-<32 hex>-<id|front>`), the handler rebuilds the `coverartarchive.org` URL from validated pieces only (no
SSRF, works after a restart), follows the redirect to `*.archive.org` only, and checks the magic numbers and the
300 KB bound (250 px thumbnails). The Internet Archive behind it is slow (3 to 20 s per thumbnail, some 502s) while the
core waits 15 s: covers are kept in memory (`src/cover-cache.js`), prefetched as soon as a round sees them once a widget
was shown, and a download still running after 12 s finishes in the background for the next render. The now playing
artwork goes through the same cache (`onMusicGetArtwork`).

### Languages

English, French, German and Spanish: manifest, runtime messages, widgets, scene summaries and user docs. Gladys
gives the language to the widgets only; device names and scene texts use the **Language of the texts** setting
(`auto` = the language of the last widget request).

## Architecture

```mermaid
flowchart LR
  L[ListenBrainz API] -- "playing-now, listens, feedback, stats" --> W[watcher]
  W --> T[tracker]
  T -- "publishSceneEvent" --> G[(Gladys)]
  W -- "publishStates" --> G
  G -- "widget / scene action requests" --> I[handlers]
  I -- "recording-feedback (user token)" --> L
  C[Cover Art Archive] -- "250 px covers" --> I
  I -- "contents, outputs" --> G
```

From the Discover tab to a state, and the Love button:

```mermaid
sequenceDiagram
  participant U as User
  participant G as Gladys
  participant I as Integration
  participant L as ListenBrainz
  U->>G: Discover tab (scan)
  G->>I: scan request
  I->>L: listens (each profile, to check it exists)
  I->>G: publishDiscoveredDevices
  U->>G: Add the device
  G->>I: device created
  I->>G: publishStates (last snapshot) + widget refresh
  loop every 30 s
    I->>L: playing-now, listens, get-feedback
    I->>G: publishStates (on change), publishSceneEvent
  end
  U->>G: Love button (widget)
  G->>I: widget action
  I->>L: feedback/recording-feedback (score 1)
  I-->>G: toast "Loved: …"
```

The integration is cloud-only (`transports: ["cloud"]`): it talks to `api.listenbrainz.org` and
`coverartarchive.org`, nothing on the local network.

## Installation

From Gladys: **Integrations → store → ListenBrainz → Install**. Then follow the [user documentation](docs/en.md):
profiles, Discover tab, optional user token.

Docker image: `ghcr.io/william-de71/gladys-listenbrainz`, multi-arch (amd64/arm64), non-root, read-only rootfs,
OCI labels and the manifest as the `io.gladysassistant.manifest` label.

## Configuration

| Key             | Type     | Notes                                                                   |
| --------------- | -------- | ----------------------------------------------------------------------- |
| `usernames`     | `string` | required; separated by commas, semicolons or new lines (spaces allowed) |
| `poll_interval` | `number` | 15–300 s, default 30                                                    |
| `language`      | `select` | `auto` (default), `en`, `fr`, `de`, `es`                                |
| `user_token`    | `secret` | optional, a UUID from listenbrainz.org/settings; only for love / unlove |

Internal key (outside the schema): `last_language`.

Manifest action: `test_connection` (listen count of every profile, owner of the token).

The token is checked once with `validate-token`; a refused token switches the connection status to disconnected
with an explicit message, a missing one leaves the integration read-only. Love / unlove only target the profile of
the token's owner (the Love button only shows on that profile).

## How it works

ListenBrainz has no push API. A watcher reads every profile in turn (default every 30 s), three calls together:
`playing-now`, `listens` (10) and `get-feedback` (score 1, 5, with metadata). Three more only when something moved
(a new listen, another track playing, a new love, a new day) or every 10 rounds: `listens` since local midnight
(up to 1,000, today's count), `listen-count` and `get-feedback-for-recordings` (the loved flags of the shown
tracks). Ten profiles cost about one request per second at most, below the ListenBrainz limit (about 30 per 10
seconds per IP); the client also reads `X-RateLimit-Remaining` / `X-RateLimit-Reset-In` and waits for the window
before running dry, and after a 429. Widgets and scene actions reuse the last snapshot while it is under 20 s old.
The devices are published with `should_poll: false`: the watcher is the only timer, and states are published only
when they change.

Errors: ListenBrainz answers `{ code, error }` with a real status: 404 unknown user, 401 bad token, 429 rate
limited. A 5xx, a network failure, and the HTML "Verifying your browser" page the MetaBrainz proxy sometimes
serves instead of JSON are retried once, then reported as "unavailable" until the next round. A 204 from the
statistics means "not computed yet" (they are computed once a day).

## Development

```bash
npm install
npm run format:check
npm run lint
npm test
npx github:GladysAssistant/integration-store . --skip-image-check
docker build -t gladys-listenbrainz .
```

Node 22 or later. The tests (`node --test`) never touch the network. Beyond the unit tests:

- `test/structure.test.js` compares the device external ids, the feature fields the Discover tab compares and
  every key of the manifest with `test/fixtures/discovery.baseline.json` (version 0.1.0): existing users never
  have to recreate a device;
- `test/i18n.test.js` checks the four languages (manifest, runtime texts, docs, READMEs) and validates the widget
  contents in each;
- `test/release.test.js` covers the release script (version, changelog, bump).

`gladys_version` is `>=5.3.0` (widgets, scene triggers and actions, `source: "devices"`, the music now playing and
the catalog keywords of Gladys 5.3).

## Release and commit convention

Releases are automatic. Every push to `main` runs the Release workflow:

```mermaid
flowchart LR
  P[push to main] --> C[CI: format, lint, tests, store checks, docker build]
  C --> V{commits since the last tag}
  V -- "docs, chore, ci, test, refactor, build only" --> N[no release]
  V -- "feat / fix / perf / breaking" --> B[build and push the image X.Y.Z + latest]
  B --> K[verify: anonymous pull amd64 + arm64, store validator, topic]
  K --> R["commit chore(release): X.Y.Z + tag vX.Y.Z (atomic push)"]
  R --> GR[GitHub Release = CHANGELOG section]
```

- Commits and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/), in English, written
  for the user: they become the changelog lines. `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING
CHANGE:` → major (minor below 1.0.0).
- `CHANGELOG.md` is generated at the release: never edit it by hand.
- The image is published and checked **before** the manifest on `main` announces the new version.
- Manual run (Actions → Release → Run workflow): `release-as` forces a version, `dry-run` only shows the version
  and the notes.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and
  deploy keys get through. The release pushes with the deploy key of the `release` environment (secret
  `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and
  `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow,
  with `version` for the image) to finish a release.

## Troubleshooting

| Symptom                               | Likely cause                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| "ListenBrainz refuses the user token" | token miscopied or reset: copy it again from your ListenBrainz settings, or empty it   |
| A profile is missing from Discover    | the username does not exist on ListenBrainz (see the integration logs)                 |
| Nothing happens while listening       | the player sends no "playing now": check your ListenBrainz profile while a track plays |
| Top charts "not computed yet"         | ListenBrainz computes the statistics once a day: wait for the next run                 |
| Device names or summaries in English  | set **Language of the texts**, or open a ListenBrainz widget once                      |

Detailed logs: set the environment variable `DEBUG=gladys-integration-sdk` on the container.

## Contributing

Issues and pull requests are welcome: bug reports with the Gladys version, the integration version and the logs
([issue templates](.github/ISSUE_TEMPLATE)). Security problems: see [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE) — see [NOTICE](NOTICE).

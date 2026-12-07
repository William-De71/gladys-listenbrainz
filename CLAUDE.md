# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for ListenBrainz: a Node.js service
(Node 22+, ESM, no build step) that runs in its own sandboxed Docker container
and talks to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency.

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/widgets.test.js          # one file
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
node .github/scripts/release.mjs plan     # the version the next release would get
```

## Architecture

```
index.js                SDK wiring only: handlers registered before connect()
src/listenbrainz-api.js ListenBrainz REST client (rate limit, retries, error kinds)
src/watcher.js          reads every followed profile on a loop -> snapshots
src/tracker.js          snapshots -> scene trigger transitions (pure logic)
src/device.js           the "ListenBrainz – <user>" devices and their states
src/events.js           scene trigger payloads
src/scene-actions.js    scene action outputs
src/widgets.js          dashboard widget contents
src/tracks.js           listens, feedback and statistics -> plain tracks
src/images.js           Cover Art Archive covers <-> widget image keys
src/cover-cache.js      covers kept in memory and prefetched (slow Internet Archive)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
.github/scripts/release.mjs         version, changelog, bump (tested in test/)
docs/illustrations/render.sh        regenerates the widget illustrations (docs/assets)
```

## Rules

- **External ids are forever**, and so is every key users store: device and
  feature external ids, feature `category` / `type` / `unit` / `min` / `max` /
  `step`, the keys of `config_schema`, `actions`, widgets and their settings,
  scene triggers (fields, variables) and scene actions (fields, outputs).
  `test/structure.test.js` compares them to `test/fixtures/discovery.baseline.json`:
  never update the baseline to make a test pass without a documented migration.
- **Now playing** (Gladys 5.3.0, `"music": {}`): the `music_*` features go
  through `gladys.publishNowPlaying` (diffed by the SDK) with
  `featureExternalIds`, only for a created device that carries them. The
  playback state stays the `playing` feature (`max: 1` forever:
  never IDLE 2). The artwork is the URL of a Cover Art Archive thumbnail,
  served by the default artwork handler of the SDK.
- **The container rootfs is read-only.** Write only under `/data`. Never log
  the user token.
- **Rate limit.** ListenBrainz allows about 30 requests per 10 seconds per
  IP: keep the three-calls-per-round budget of `watcher.js` (the counters
  only when something moved), never add a call per widget render.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing. Scope `security` lands under "Security", a description
  starting with "remove" / "drop" under "Removed".
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language. A field older cores
  do not know needs a higher `gladys_version` minimum (see `src/constants.js`
  of the integration-store).
- **Widget illustrations.** `docs/assets/widgets.<lang>.png` are generated
  from the widget code by `docs/illustrations/render.sh`: run it again after
  any change to a widget content, and keep them labelled as illustrations.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network.

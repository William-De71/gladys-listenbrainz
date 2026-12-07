# Gladys ListenBrainz

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-listenbrainz?sort=semver)](https://github.com/William-De71/gladys-listenbrainz/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-listenbrainz/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-listenbrainz/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ListenBrainz für Gladys Assistant](cover.jpg)

Externe [Gladys Assistant](https://gladysassistant.com)-Integration für **ListenBrainz**: was du hörst, deine
Wiedergaben, von der Musik gesteuerte **Szenen** und **Dashboard-Widgets**, gebaut auf
`@gladysassistant/integration-sdk`.

[ListenBrainz](https://listenbrainz.org/) ist der freie und quelloffene Hörverlauf der MetaBrainz-Stiftung.
Navidrome, Jellyfin, Plex, Pano Scrobbler, Web Scrobbler, Spotify (über den ListenBrainz-Connector) und viele mehr
senden ihm, was du spielst: Eine Integration deckt sie alle ab. Kein API-Schlüssel und kein Abo: Profile sind
öffentlich.

![Das Widget „ListenBrainz läuft gerade“ (Cover, Wiedergaben heute und insgesamt, Lieben-Schaltfläche) neben „ListenBrainz zuletzt gehört“ (die neuesten Titel, der laufende und die geliebten markiert) und „ListenBrainz Top-Listen“ (Top-Alben des Monats als Cover-Raster), mit einem erfundenen Profil und erfundenen Covern — erzeugte Illustration, kein Screenshot](docs/assets/widgets.de.png)

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Community-Integration, nicht mit der MetaBrainz-Stiftung verbunden oder von ihr unterstützt.

## Inhalt

- [Funktionen](#funktionen)
- [Architektur](#architektur)
- [Installation](#installation)
- [Konfiguration](#konfiguration)
- [Funktionsweise](#funktionsweise)
- [Entwicklung](#entwicklung)
- [Release und Commit-Konvention](#release-und-commit-konvention)
- [Fehlerbehebung](#fehlerbehebung)
- [Mitwirken](#mitwirken)
- [Lizenz](#lizenz)

## Funktionen

### Geräte

Ein Gerät pro abonniertem Profil (höchstens 10), angeboten im Reiter Entdecken, alle Funktionen nur lesend:

| Funktion                       | Kategorie / Typ                                 | Hinweise                                                 |
| ------------------------------ | ----------------------------------------------- | -------------------------------------------------------- |
| Hört gerade                    | `music` / `playback_state`                      | 1, solange ein Titel läuft                               |
| Aktueller oder letzter Titel   | `text` / `text`                                 | „Interpret – Titel“, nie geleert                         |
| Wiedergaben heute              | `counter-sensor` / `integer`                    | seit Mitternacht in der Zeitzone von Gladys (`TZ`)       |
| Wiedergaben insgesamt          | `counter-sensor` / `integer`                    | unbekannte Zähler werden weggelassen, nie als 0 gesendet |
| Titel, Interpret, Album, Cover | `music` / `title`, `artist`, `album`, `artwork` | Now Playing von Gladys 5.3, leer, wenn nichts läuft      |

Die `music`-Funktionen (`"music": {}`) laufen über `publishNowPlaying`, nur bei Änderungen; das Cover liefert das SDK
hinter einem Schlüssel aus. Weder Dauer noch Position, und keine Musik-Box im Dashboard: Ein Profil ist kein Player,
der auf Wiedergabe / Pause hört.

Externe IDs: `ext:<Selektor>:user:<Benutzername klein, [^a-z0-9._-] als „_“>[:<Funktion>]` (MusicBrainz-Namen dürfen
Leerzeichen enthalten).

### Szenen-Auslöser

| Auslöser            | Löst aus, wenn…                                                  | Filter                                  |
| ------------------- | ---------------------------------------------------------------- | --------------------------------------- |
| `track_started`     | ein Titel läuft, der bei der vorigen Abfrage nicht lief          | Profil (`source: "devices"`), Interpret |
| `listening_started` | etwas läuft, nachdem nichts lief                                 | Profil                                  |
| `listening_stopped` | zwei Abfragen hintereinander nichts lief (Session-Dauer, Anzahl) | Profil                                  |
| `track_loved`       | ein neuer Titel oben in den Lieblingstiteln erscheint            | Profil, Interpret                       |

Die erste Abfrage nach einem Start ist die Ausgangslage (eine laufende Session wird nicht nachgespielt). Ein
`track_started` pro Titelwechsel: Derselbe Titel zweimal hintereinander ist ein Ereignis.

Beispiel: **Wiedergabe gestartet** (Profil „rob“) → Wohnzimmer dimmen und den Verstärker einschalten; **Wiedergabe
beendet** → ihn ausschalten und `{{triggerEvent.data.summary}}` senden („rob hat nach 42 Min. aufgehört zu hören (11
Titel).“).

### Szenenaktionen

`get_now_playing`, `get_stats` (heute / insgesamt, Top-Künstler, -Album und -Titel eines Zeitraums), `love_track` und
`unlove_track` (Konto des Benutzertokens; leere Felder = der laufende oder letzte Titel, ein getippter Titel wird in
MusicBrainz gesucht).

Beispiel: jeden Abend um 22:00 → **ListenBrainz: Hörstatistiken** → eine Nachricht mit seiner Ausgabe `summary`
senden.

### Dashboard-Widgets

| Widget          | Inhalt                                                                                               |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `now_playing`   | Cover, Titel, Interpret · Album, Kacheln heute / insgesamt, Status, Lieben-Schaltfläche, Profil-Link |
| `recent_tracks` | Kartenliste (1–8) mit Covern, Daten, Markierungen „Jetzt“ und „♥“, MusicBrainz-Links                 |
| `top_charts`    | Top-Künstler / -Alben (Cover-Raster, bis 12) / -Titel, von dieser Woche bis zur gesamten Zeit        |

`now_playing` und `recent_tracks` werden bei jeder vom Watcher gesehenen Änderung und beim Hinzufügen eines Geräts
angestoßen (`requestWidgetRefresh`).

Die Cover kommen aus dem Cover Art Archive: Der Bildschlüssel des Widgets kodiert die MBID der Veröffentlichung und die
Bild-ID (`caa-<32 hex>-<id|front>`), der Handler baut die URL von `coverartarchive.org` nur aus geprüften Teilen
zusammen (kein SSRF, funktioniert nach einem Neustart), folgt der Weiterleitung nur zu `*.archive.org` und prüft die
Magic Numbers und die Grenze von 300 KB (Vorschaubilder mit 250 px). Das Internet Archive dahinter ist langsam (3 bis 20 s pro Vorschaubild, einige
502), während der Kern 15 s wartet: Cover werden im Speicher gehalten (`src/cover-cache.js`), vorab geladen, sobald
eine Runde sie sieht und ein Widget angezeigt wurde, und ein Download, der nach 12 s noch läuft, endet im Hintergrund
für die nächste Anzeige. Das Cover des Now Playing nutzt denselben Cache (`onMusicGetArtwork`).

### Sprachen

Englisch, Französisch, Deutsch und Spanisch: Manifest, Meldungen, Widgets, Szenen-Zusammenfassungen und Dokumentation.
Gladys gibt die Sprache nur den Widgets mit; Gerätenamen und Szenentexte folgen der Einstellung **Sprache der Texte**
(`auto` = die Sprache der letzten Widget-Anfrage).

## Architektur

```mermaid
flowchart LR
  L[ListenBrainz-API] -- "playing-now, listens, feedback, stats" --> W[watcher]
  W --> T[tracker]
  T -- "publishSceneEvent" --> G[(Gladys)]
  W -- "publishStates" --> G
  G -- "Widget- / Szenenaktions-Anfragen" --> I[Handler]
  I -- "recording-feedback (Benutzertoken)" --> L
  C[Cover Art Archive] -- "Cover 250 px" --> I
  I -- "Inhalte, Ausgaben" --> G
```

Vom Reiter Entdecken zu einem Zustand, und die Lieben-Schaltfläche:

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant G as Gladys
  participant I as Integration
  participant L as ListenBrainz
  U->>G: Reiter Entdecken (Scan)
  G->>I: Scan-Anfrage
  I->>L: listens (jedes Profil, um zu prüfen, dass es existiert)
  I->>G: publishDiscoveredDevices
  U->>G: Gerät hinzufügen
  G->>I: Gerät erstellt
  I->>G: publishStates (letzte Momentaufnahme) + Widget-Aktualisierung
  loop alle 30 s
    I->>L: playing-now, listens, get-feedback
    I->>G: publishStates (bei Änderung), publishSceneEvent
  end
  U->>G: Lieben-Schaltfläche (Widget)
  G->>I: Widget-Aktion
  I->>L: feedback/recording-feedback (score 1)
  I-->>G: Meldung „Zu den Lieblingstiteln hinzugefügt: …“
```

Die Integration ist reine Cloud (`transports: ["cloud"]`): Sie spricht mit `api.listenbrainz.org` und
`coverartarchive.org`, nichts im lokalen Netz.

## Installation

In Gladys: **Integrationen → Store → ListenBrainz → Installieren**. Folge dann der
[Benutzerdokumentation](docs/de.md): Profile, Reiter Entdecken, optionales Benutzertoken.

Docker-Image: `ghcr.io/william-de71/gladys-listenbrainz`, Multi-Arch (amd64/arm64), ohne Root, schreibgeschütztes
Dateisystem, OCI-Labels und das Manifest im Label `io.gladysassistant.manifest`.

## Konfiguration

| Schlüssel       | Typ      | Hinweise                                                                              |
| --------------- | -------- | ------------------------------------------------------------------------------------- |
| `usernames`     | `string` | Pflicht; durch Kommas, Semikolons oder Zeilenumbrüche getrennt (Leerzeichen erlaubt)  |
| `poll_interval` | `number` | 15–300 s, Standard 30                                                                 |
| `language`      | `select` | `auto` (Standard), `en`, `fr`, `de`, `es`                                             |
| `user_token`    | `secret` | optional, eine UUID aus listenbrainz.org/settings; nur zum Lieben / Nicht-mehr-Lieben |

Interner Schlüssel (außerhalb des Schemas): `last_language`.

Manifest-Aktion: `test_connection` (Wiedergaben jedes Profils, Besitzer des Tokens).

Das Token wird einmal mit `validate-token` geprüft; ein abgelehntes Token setzt den Verbindungsstatus mit einer klaren
Meldung auf getrennt, ohne Token bleibt die Integration nur lesend. Lieben / Nicht-mehr-Lieben zielt nur auf das Profil
des Token-Besitzers (die Lieben-Schaltfläche erscheint nur bei diesem Profil).

## Funktionsweise

ListenBrainz hat keine Push-API. Ein Watcher liest jedes Profil der Reihe nach (standardmäßig alle 30 s), drei Aufrufe
zusammen: `playing-now`, `listens` (10) und `get-feedback` (score 1, 5, mit Metadaten). Drei weitere nur, wenn sich
etwas bewegt hat (neue Wiedergabe, anderer laufender Titel, neuer Lieblingstitel, neuer Tag) oder alle 10 Runden:
`listens` seit Mitternacht (bis 1.000, Tageszähler), `listen-count` und `get-feedback-for-recordings` (Lieblingstitel
unter den angezeigten). Zehn Profile kosten höchstens etwa eine Anfrage pro Sekunde, unter der Grenze von ListenBrainz
(etwa 30 pro 10 Sekunden und IP); der Client liest außerdem `X-RateLimit-Remaining` / `X-RateLimit-Reset-In` und
wartet auf das Fenster, bevor es aufgebraucht ist, und nach einem 429. Widgets und Szenenaktionen nutzen die letzte
Momentaufnahme, solange sie jünger als 20 s ist. Die Geräte werden mit `should_poll: false` veröffentlicht: Der
Watcher ist der einzige Timer, und Zustände werden nur bei Änderungen gesendet.

Fehler: ListenBrainz antwortet `{ code, error }` mit echtem Status: 404 unbekannter Benutzer, 401 falsches Token, 429
Limit erreicht. Ein 5xx, ein Netzwerkfehler und die HTML-Seite „Verifying your browser“, die der Proxy von MetaBrainz
manchmal statt JSON liefert, werden einmal wiederholt und dann bis zur nächsten Runde als „nicht verfügbar“ gemeldet.
Ein 204 der Statistiken bedeutet „noch nicht berechnet“ (sie werden einmal am Tag berechnet).

## Entwicklung

```bash
npm install
npm run format:check
npm run lint
npm test
npx github:GladysAssistant/integration-store . --skip-image-check
docker build -t gladys-listenbrainz .
```

Node 22 oder neuer. Die Tests (`node --test`) gehen nie ins Netz. Über die Unit-Tests hinaus:

- `test/structure.test.js` vergleicht die externen IDs, die vom Reiter Entdecken verglichenen Funktionsfelder und
  jeden Schlüssel des Manifests mit `test/fixtures/discovery.baseline.json` (Version 0.1.0): Bestehende Nutzer müssen
  nie ein Gerät neu anlegen;
- `test/i18n.test.js` prüft die vier Sprachen (Manifest, Texte, Dokumentation, READMEs) und validiert die
  Widget-Inhalte in jeder;
- `test/release.test.js` deckt das Release-Skript ab (Version, Changelog, Versionssprung).

`gladys_version` ist `>=5.3.0` (Widgets, Szenen-Auslöser und -Aktionen, `source: "devices"`, Musik-Now-Playing und
Katalog-Schlüsselwörter von Gladys 5.3).

## Release und Commit-Konvention

Releases sind automatisch. Jeder Push auf `main` startet den Release-Workflow:

```mermaid
flowchart LR
  P[Push auf main] --> C[CI: Format, Lint, Tests, Store-Prüfungen, Docker-Build]
  C --> V{Commits seit dem letzten Tag}
  V -- "nur docs, chore, ci, test, refactor, build" --> N[kein Release]
  V -- "feat / fix / perf / breaking" --> B[Image X.Y.Z + latest bauen und pushen]
  B --> K[Prüfung: anonymer Pull amd64 + arm64, Store-Validator, Topic]
  K --> R["Commit chore(release): X.Y.Z + Tag vX.Y.Z (atomarer Push)"]
  R --> GR[GitHub Release = CHANGELOG-Abschnitt]
```

- Commits und PR-Titel folgen [Conventional Commits](https://www.conventionalcommits.org/de/), auf Englisch, für den
  Nutzer geschrieben: Sie werden zu den Changelog-Zeilen. `feat` → minor, `fix` / `perf` → patch, `!` oder `BREAKING
CHANGE:` → major (minor unter 1.0.0).
- `CHANGELOG.md` wird beim Release erzeugt: nie von Hand bearbeiten.
- Das Image wird veröffentlicht und geprüft, **bevor** das Manifest auf `main` die neue Version ankündigt.
- Manueller Start (Actions → Release → Run workflow): `release-as` erzwingt eine Version, `dry-run` zeigt nur Version
  und Notizen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die `v*`-Tags; nur der
  Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret
  `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf von einem anderen Branch bekommt ihn nie. `build.yml` und
  `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starte sie von Hand (Actions → Run
  workflow, mit `version` für das Image), um ein Release abzuschließen.

## Fehlerbehebung

| Symptom                                         | Wahrscheinliche Ursache                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| „ListenBrainz lehnt das Benutzertoken ab“       | Token falsch kopiert oder zurückgesetzt: erneut aus den ListenBrainz-Einstellungen kopieren oder leeren |
| Ein Profil fehlt in Entdecken                   | der Benutzername existiert auf ListenBrainz nicht (siehe Logs der Integration)                          |
| Beim Hören passiert nichts                      | der Player sendet kein „läuft gerade“: Schau beim Hören in dein ListenBrainz-Profil                     |
| Top-Listen „noch nicht berechnet“               | ListenBrainz berechnet die Statistiken einmal am Tag: auf die nächste Berechnung warten                 |
| Gerätenamen oder Zusammenfassungen auf Englisch | **Sprache der Texte** einstellen oder einmal ein ListenBrainz-Widget öffnen                             |

Ausführliche Logs: Umgebungsvariable `DEBUG=gladys-integration-sdk` am Container setzen.

## Mitwirken

Issues und Pull Requests sind willkommen: Fehlerberichte mit der Gladys-Version, der Version der Integration und den
Logs ([Issue-Vorlagen](.github/ISSUE_TEMPLATE)). Sicherheitsprobleme: siehe [SECURITY.md](SECURITY.md).

## Lizenz

[Apache-2.0](LICENSE) — siehe [NOTICE](NOTICE).

# Gladys ListenBrainz

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-listenbrainz?sort=semver)](https://github.com/William-De71/gladys-listenbrainz/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-listenbrainz/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-listenbrainz/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ListenBrainz pour Gladys Assistant](cover.jpg)

Intégration externe [Gladys Assistant](https://gladysassistant.com) pour **ListenBrainz** : ce que vous écoutez, vos
écoutes, des **scènes** pilotées par la musique et des **widgets** de tableau de bord, construite sur
`@gladysassistant/integration-sdk`.

[ListenBrainz](https://listenbrainz.org/) est l'historique d'écoute libre et gratuit de la fondation MetaBrainz.
Navidrome, Jellyfin, Plex, Pano Scrobbler, Web Scrobbler, Spotify (via le connecteur ListenBrainz) et bien d'autres
lui envoient ce que vous jouez : une seule intégration les couvre tous. Ni clé d'API ni abonnement : les profils sont
publics.

![Le widget « ListenBrainz en écoute » (pochette, écoutes du jour et au total, bouton J’aime), à côté de « ListenBrainz écoutes récentes » (les derniers titres, celui en cours et les coups de cœur signalés) et « ListenBrainz tops » (albums préférés du mois en grille de pochettes), avec un profil et des pochettes inventés — illustration générée, pas une capture d’écran](docs/assets/widgets.fr.png)

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Intégration communautaire, non affiliée à la fondation MetaBrainz ni approuvée par elle.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Installation](#installation)
- [Configuration](#configuration)
- [Fonctionnement](#fonctionnement)
- [Développement](#développement)
- [Release et convention de commits](#release-et-convention-de-commits)
- [Dépannage](#dépannage)
- [Contribuer](#contribuer)
- [Licence](#licence)

## Fonctionnalités

### Appareils

Un appareil par profil suivi (10 au maximum), proposé dans l'onglet Découverte, toutes les fonctionnalités en lecture
seule :

| Fonctionnalité                  | Catégorie / type                                | Remarques                                                |
| ------------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| En écoute                       | `music` / `playback_state`                      | 1 pendant la lecture d'un titre                          |
| Titre en cours ou dernier titre | `text` / `text`                                 | « Artiste – Titre », jamais vidé                         |
| Écoutes du jour                 | `counter-sensor` / `integer`                    | depuis minuit dans le fuseau de Gladys (`TZ`)            |
| Écoutes au total                | `counter-sensor` / `integer`                    | un compteur inconnu est omis, jamais publié à 0          |
| Titre, Artiste, Album, Pochette | `music` / `title`, `artist`, `album`, `artwork` | lecture en cours de Gladys 5.3, vides quand rien ne joue |

Les fonctionnalités `music` (`"music": {}`) passent par `publishNowPlaying`, seulement quand elles changent ; la
pochette est servie derrière une clé par le SDK. Ni durée ni position, et pas de boîte musique sur le tableau de bord :
un profil n'est pas un lecteur qui obéit à lecture / pause.

Identifiants externes : `ext:<sélecteur>:user:<nom en minuscules, [^a-z0-9._-] remplacé par « _ »>[:<fonctionnalité>]`
(un nom MusicBrainz peut contenir des espaces).

### Déclencheurs de scène

| Déclencheur         | Se déclenche quand…                                             | Filtres                               |
| ------------------- | --------------------------------------------------------------- | ------------------------------------- |
| `track_started`     | un titre qui ne jouait pas à la lecture précédente joue         | profil (`source: "devices"`), artiste |
| `listening_started` | quelque chose joue après rien                                   | profil                                |
| `listening_stopped` | rien n'a joué deux lectures de suite (durée de session, nombre) | profil                                |
| `track_loved`       | un nouveau titre apparaît en tête des coups de cœur             | profil, artiste                       |

La première lecture après un démarrage sert de référence (une session en cours ne rejoue rien). Un `track_started`
par changement de titre : le même titre deux fois de suite fait un seul événement.

Exemple : **Début d'écoute** (profil « rob ») → tamiser le salon et allumer l'ampli ; **Fin d'écoute** → l'éteindre
et envoyer `{{triggerEvent.data.summary}}` (« rob a arrêté d'écouter après 42 min (11 titres). »).

### Actions de scène

`get_now_playing`, `get_stats` (jour / total, artiste, album et titre préférés sur une période), `love_track` et
`unlove_track` (compte du jeton utilisateur ; champs vides = le titre en cours ou le dernier, un titre tapé est
cherché dans MusicBrainz).

Exemple : chaque soir à 22 h → **ListenBrainz : statistiques d'écoute** → envoyer un message avec sa sortie `summary`.

### Widgets du tableau de bord

| Widget          | Contenu                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `now_playing`   | pochette, titre, artiste · album, tuiles jour / total, état, bouton J'aime / Je n'aime plus, lien du profil |
| `recent_tracks` | liste de cartes (1 à 8) avec pochettes, dates, badges « en cours » et « ♥ », liens MusicBrainz              |
| `top_charts`    | artistes / albums (grille de pochettes, jusqu'à 12) / titres préférés, de cette semaine à depuis toujours   |

`now_playing` et `recent_tracks` sont relancés (`requestWidgetRefresh`) à chaque changement vu par le watcher, et à
l'ajout d'un appareil.

Les pochettes viennent du Cover Art Archive : la clé d'image du widget encode le MBID de la sortie et l'identifiant
de l'image (`caa-<32 hex>-<id|front>`), le gestionnaire reconstruit l'URL `coverartarchive.org` à partir de morceaux
validés seulement (pas de SSRF, marche après un redémarrage), ne suit la redirection que vers `*.archive.org`, et
vérifie les octets magiques et la limite de 300 Ko (vignettes de 250 px). L'Internet Archive derrière est lent (3 à 20 s par vignette, quelques 502) alors que le
cœur attend 15 s : les pochettes sont gardées en mémoire (`src/cover-cache.js`), préchargées dès qu'un cycle les voit
une fois qu'un widget a été affiché, et un téléchargement encore en cours après 12 s se termine en arrière-plan pour
l'affichage suivant. La pochette de la lecture en cours passe par le même cache (`onMusicGetArtwork`).

### Langues

Anglais, français, allemand et espagnol : manifeste, messages, widgets, résumés de scène et documentation. Gladys ne
donne la langue qu'aux widgets ; les noms d'appareils et les textes de scène suivent le réglage **Langue des textes**
(`auto` = la langue de la dernière requête de widget).

## Architecture

```mermaid
flowchart LR
  L[API ListenBrainz] -- "playing-now, listens, feedback, stats" --> W[watcher]
  W --> T[tracker]
  T -- "publishSceneEvent" --> G[(Gladys)]
  W -- "publishStates" --> G
  G -- "requêtes de widget / d'action de scène" --> I[gestionnaires]
  I -- "recording-feedback (jeton utilisateur)" --> L
  C[Cover Art Archive] -- "pochettes 250 px" --> I
  I -- "contenus, sorties" --> G
```

De l'onglet Découverte à un état, et le bouton J'aime :

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  participant L as ListenBrainz
  U->>G: onglet Découverte (scan)
  G->>I: demande de scan
  I->>L: listens (chaque profil, pour vérifier qu'il existe)
  I->>G: publishDiscoveredDevices
  U->>G: ajouter l'appareil
  G->>I: appareil créé
  I->>G: publishStates (dernier instantané) + rafraîchissement des widgets
  loop toutes les 30 s
    I->>L: playing-now, listens, get-feedback
    I->>G: publishStates (si changement), publishSceneEvent
  end
  U->>G: bouton J'aime (widget)
  G->>I: action de widget
  I->>L: feedback/recording-feedback (score 1)
  I-->>G: notification « Ajouté aux coups de cœur : … »
```

L'intégration est uniquement cloud (`transports: ["cloud"]`) : elle parle à `api.listenbrainz.org` et à
`coverartarchive.org`, rien sur le réseau local.

## Installation

Depuis Gladys : **Intégrations → store → ListenBrainz → Installer**. Suivez ensuite la
[documentation utilisateur](docs/fr.md) : profils, onglet Découverte, jeton utilisateur optionnel.

Image Docker : `ghcr.io/william-de71/gladys-listenbrainz`, multi-architecture (amd64/arm64), non-root, système de
fichiers en lecture seule, labels OCI et manifeste dans le label `io.gladysassistant.manifest`.

## Configuration

| Clé             | Type     | Remarques                                                                                      |
| --------------- | -------- | ---------------------------------------------------------------------------------------------- |
| `usernames`     | `string` | obligatoire ; séparés par des virgules, points-virgules ou retours à la ligne (espaces permis) |
| `poll_interval` | `number` | 15 à 300 s, 30 par défaut                                                                      |
| `language`      | `select` | `auto` (défaut), `en`, `fr`, `de`, `es`                                                        |
| `user_token`    | `secret` | optionnel, un UUID de listenbrainz.org/settings ; seulement pour aimer / ne plus aimer         |

Clé interne (hors schéma) : `last_language`.

Action du manifeste : `test_connection` (nombre d'écoutes de chaque profil, propriétaire du jeton).

Le jeton est vérifié une fois avec `validate-token` ; un jeton refusé passe le statut de connexion à déconnecté avec
un message explicite, l'absence de jeton laisse l'intégration en lecture seule. Aimer / ne plus aimer ne vise que le
profil du propriétaire du jeton (le bouton J'aime n'apparaît que sur ce profil).

## Fonctionnement

ListenBrainz n'a pas d'API push. Un watcher lit chaque profil à tour de rôle (toutes les 30 s par défaut), trois
appels ensemble : `playing-now`, `listens` (10) et `get-feedback` (score 1, 5, avec métadonnées). Trois de plus
seulement quand quelque chose a bougé (nouvelle écoute, autre titre en cours, nouveau coup de cœur, nouveau jour) ou
tous les 10 cycles : `listens` depuis minuit (jusqu'à 1 000, compteur du jour), `listen-count` et
`get-feedback-for-recordings` (coups de cœur des titres affichés). Dix profils coûtent au plus environ une requête par
seconde, sous la limite de ListenBrainz (environ 30 par 10 secondes et par IP) ; le client lit aussi
`X-RateLimit-Remaining` / `X-RateLimit-Reset-In` et attend la fenêtre avant d'être à sec, et après un 429. Les widgets
et actions de scène réutilisent le dernier instantané tant qu'il a moins de 20 s. Les appareils sont publiés avec
`should_poll: false` : le watcher est le seul minuteur, et les états ne sont publiés que lorsqu'ils changent.

Erreurs : ListenBrainz répond `{ code, error }` avec un vrai statut : 404 utilisateur inconnu, 401 mauvais jeton, 429
limite atteinte. Un 5xx, une erreur réseau et la page HTML « Verifying your browser » que le proxy de MetaBrainz sert
parfois à la place du JSON sont réessayés une fois, puis signalés « indisponible » jusqu'au cycle suivant. Un 204 des
statistiques veut dire « pas encore calculé » (elles sont calculées une fois par jour).

## Développement

```bash
npm install
npm run format:check
npm run lint
npm test
npx github:GladysAssistant/integration-store . --skip-image-check
docker build -t gladys-listenbrainz .
```

Node 22 ou plus. Les tests (`node --test`) ne touchent jamais au réseau. En plus des tests unitaires :

- `test/structure.test.js` compare les identifiants externes, les champs de fonctionnalité comparés par l'onglet
  Découverte et toutes les clés du manifeste à `test/fixtures/discovery.baseline.json` (version 0.1.0) : les
  utilisateurs existants n'ont jamais à recréer un appareil ;
- `test/i18n.test.js` vérifie les quatre langues (manifeste, textes, documentation, README) et valide les contenus
  de widget dans chacune ;
- `test/release.test.js` couvre le script de release (version, changelog, montée de version).

`gladys_version` vaut `>=5.3.0` (widgets, déclencheurs et actions de scène, `source: "devices"`, lecture en cours
musicale et mots-clés du catalogue de Gladys 5.3).

## Release et convention de commits

Les releases sont automatiques. Chaque push sur `main` lance le workflow Release :

```mermaid
flowchart LR
  P[push sur main] --> C[CI : format, lint, tests, contrôles du store, build docker]
  C --> V{commits depuis le dernier tag}
  V -- "docs, chore, ci, test, refactor, build seuls" --> N[pas de release]
  V -- "feat / fix / perf / breaking" --> B[build et push de l'image X.Y.Z + latest]
  B --> K[vérification : pull anonyme amd64 + arm64, validateur du store, topic]
  K --> R["commit chore(release): X.Y.Z + tag vX.Y.Z (push atomique)"]
  R --> GR[GitHub Release = section du CHANGELOG]
```

- Les commits et titres de PR suivent [Conventional Commits](https://www.conventionalcommits.org/fr/), en anglais,
  écrits pour l'utilisateur : ils deviennent les lignes du changelog. `feat` → minor, `fix` / `perf` → patch, `!`
  ou `BREAKING CHANGE:` → major (minor sous 1.0.0).
- `CHANGELOG.md` est généré à la release : ne jamais l'éditer à la main.
- L'image est publiée et vérifiée **avant** que le manifeste sur `main` annonce la nouvelle version.
- Lancement manuel (Actions → Release → Run workflow) : `release-as` force une version, `dry-run` affiche seulement
  la version et les notes.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le
  mainteneur et les deploy keys passent. La release pousse avec la deploy key de l'environnement `release` (secret
  `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l'obtient jamais. `build.yml` et
  `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run
  workflow, avec `version` pour l'image) pour terminer une release.

## Dépannage

| Symptôme                                     | Cause probable                                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| « ListenBrainz refuse le jeton utilisateur » | jeton mal copié ou réinitialisé : recopiez-le depuis vos réglages ListenBrainz, ou videz-le    |
| Un profil manque dans Découverte             | le nom d'utilisateur n'existe pas sur ListenBrainz (voir les journaux de l'intégration)        |
| Rien ne se passe en écoutant                 | le lecteur n'envoie pas de « titre en cours » : regardez votre profil ListenBrainz en écoutant |
| Tops « pas encore calculés »                 | ListenBrainz calcule les statistiques une fois par jour : attendez le prochain calcul          |
| Noms d'appareils ou résumés en anglais       | réglez **Langue des textes**, ou affichez une fois un widget ListenBrainz                      |

Journaux détaillés : variable d'environnement `DEBUG=gladys-integration-sdk` sur le conteneur.

## Contribuer

Issues et pull requests bienvenues : rapports de bug avec la version de Gladys, celle de l'intégration et les
journaux ([modèles d'issue](.github/ISSUE_TEMPLATE)). Problème de sécurité : voir [SECURITY.md](SECURITY.md).

## Licence

[Apache-2.0](LICENSE) — voir [NOTICE](NOTICE).

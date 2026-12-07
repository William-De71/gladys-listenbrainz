# Gladys ListenBrainz

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-listenbrainz?sort=semver)](https://github.com/William-De71/gladys-listenbrainz/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-listenbrainz/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-listenbrainz/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ListenBrainz para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para **ListenBrainz**: lo que escuchas, tus
escuchas, **escenas** guiadas por la música y **widgets** del panel, construida sobre
`@gladysassistant/integration-sdk`.

[ListenBrainz](https://listenbrainz.org/) es el historial de escucha libre y gratuito de la fundación MetaBrainz.
Navidrome, Jellyfin, Plex, Pano Scrobbler, Web Scrobbler, Spotify (mediante el conector de ListenBrainz) y muchos más
le envían lo que reproduces: una sola integración los cubre todos. Sin clave de API ni suscripción: los perfiles son
públicos.

![El widget «ListenBrainz sonando ahora» (portada, escuchas de hoy y en total, botón Me encanta), junto a «ListenBrainz últimas escuchas» (las últimas canciones, la que suena y las favoritas marcadas) y «ListenBrainz tops» (álbumes favoritos del mes en cuadrícula de portadas), con un perfil y portadas inventados — ilustración generada, no una captura de pantalla](docs/assets/widgets.es.png)

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, no afiliada a la fundación MetaBrainz ni respaldada por ella.

## Índice

- [Funciones](#funciones)
- [Arquitectura](#arquitectura)
- [Instalación](#instalación)
- [Configuración](#configuración)
- [Funcionamiento](#funcionamiento)
- [Desarrollo](#desarrollo)
- [Release y convención de commits](#release-y-convención-de-commits)
- [Solución de problemas](#solución-de-problemas)
- [Contribuir](#contribuir)
- [Licencia](#licencia)

## Funciones

### Dispositivos

Un dispositivo por perfil seguido (10 como máximo), ofrecido en la pestaña Descubrir, todas las funciones de solo
lectura:

| Función                         | Categoría / tipo                                | Notas                                                      |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------------------- |
| Escuchando                      | `music` / `playback_state`                      | 1 mientras suena una canción                               |
| Canción actual o última         | `text` / `text`                                 | «Artista – Canción», nunca se vacía                        |
| Escuchas de hoy                 | `counter-sensor` / `integer`                    | desde medianoche en la zona horaria de Gladys (`TZ`)       |
| Escuchas en total               | `counter-sensor` / `integer`                    | un contador desconocido se omite, nunca se publica como 0  |
| Título, Artista, Álbum, Portada | `music` / `title`, `artist`, `album`, `artwork` | reproducción actual de Gladys 5.3, vacías si no suena nada |

Las funciones `music` (`"music": {}`) pasan por `publishNowPlaying`, solo cuando cambian; el SDK sirve la portada
detrás de una clave. Ni duración ni posición, y sin caja de música en el panel: un perfil no es un reproductor que
obedezca a reproducir / pausa.

Identificadores externos: `ext:<selector>:user:<nombre en minúsculas, [^a-z0-9._-] como «_»>[:<función>]` (un nombre
de MusicBrainz puede tener espacios).

### Disparadores de escena

| Disparador          | Se activa cuando…                                                       | Filtros                               |
| ------------------- | ----------------------------------------------------------------------- | ------------------------------------- |
| `track_started`     | suena una canción que no sonaba en la lectura anterior                  | perfil (`source: "devices"`), artista |
| `listening_started` | algo suena después de nada                                              | perfil                                |
| `listening_stopped` | no ha sonado nada en dos lecturas seguidas (duración de sesión, número) | perfil                                |
| `track_loved`       | una nueva canción aparece arriba en las favoritas                       | perfil, artista                       |

La primera lectura tras un arranque sirve de referencia (una sesión en curso no se repite). Un `track_started` por
cambio de canción: la misma canción dos veces seguidas es un solo evento.

Ejemplo: **Inicio de escucha** (perfil «rob») → atenuar el salón y encender el amplificador; **Fin de escucha** →
apagarlo y enviar `{{triggerEvent.data.summary}}` («rob ha dejado de escuchar tras 42 min (11 canciones).»).

### Acciones de escena

`get_now_playing`, `get_stats` (hoy / total, artista, álbum y canción favoritos de un periodo), `love_track` y
`unlove_track` (cuenta del token de usuario; campos vacíos = la canción actual o la última, una canción escrita se
busca en MusicBrainz).

Ejemplo: cada noche a las 22:00 → **ListenBrainz: estadísticas de escucha** → enviar un mensaje con su salida
`summary`.

### Widgets del panel

| Widget          | Contenido                                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `now_playing`   | portada, título, artista · álbum, mosaicos hoy / total, estado, botón Me encanta, enlace del perfil         |
| `recent_tracks` | lista de tarjetas (1–8) con portadas, fechas, insignias «ahora» y «♥», enlaces de MusicBrainz               |
| `top_charts`    | artistas / álbumes (cuadrícula de portadas, hasta 12) / canciones favoritos, de esta semana a desde siempre |

`now_playing` y `recent_tracks` se refrescan (`requestWidgetRefresh`) con cada cambio visto por el watcher y al
añadir un dispositivo.

Las portadas vienen del Cover Art Archive: la clave de imagen del widget codifica el MBID de la publicación y el id de
la imagen (`caa-<32 hex>-<id|front>`), el gestor reconstruye la URL de `coverartarchive.org` solo a partir de piezas
validadas (sin SSRF, funciona tras un reinicio), solo sigue la redirección hacia `*.archive.org`, y comprueba los
números mágicos y el límite de 300 KB (miniaturas de 250 px). El Internet Archive que hay detrás es lento (3 a 20 s por miniatura, algunos 502)
mientras el núcleo espera 15 s: las portadas se guardan en memoria (`src/cover-cache.js`), se precargan en cuanto una
ronda las ve una vez mostrado un widget, y una descarga aún en curso tras 12 s termina en segundo plano para la
siguiente visualización. La portada de la reproducción actual pasa por la misma caché (`onMusicGetArtwork`).

### Idiomas

Inglés, francés, alemán y español: manifiesto, mensajes, widgets, resúmenes de escena y documentación. Gladys solo da
el idioma a los widgets; los nombres de dispositivos y los textos de escena siguen el ajuste **Idioma de los textos**
(`auto` = el idioma de la última petición de widget).

## Arquitectura

```mermaid
flowchart LR
  L[API de ListenBrainz] -- "playing-now, listens, feedback, stats" --> W[watcher]
  W --> T[tracker]
  T -- "publishSceneEvent" --> G[(Gladys)]
  W -- "publishStates" --> G
  G -- "peticiones de widget / acción de escena" --> I[gestores]
  I -- "recording-feedback (token de usuario)" --> L
  C[Cover Art Archive] -- "portadas 250 px" --> I
  I -- "contenidos, salidas" --> G
```

De la pestaña Descubrir a un estado, y el botón Me encanta:

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  participant L as ListenBrainz
  U->>G: pestaña Descubrir (escaneo)
  G->>I: petición de escaneo
  I->>L: listens (cada perfil, para comprobar que existe)
  I->>G: publishDiscoveredDevices
  U->>G: añadir el dispositivo
  G->>I: dispositivo creado
  I->>G: publishStates (última instantánea) + refresco de widgets
  loop cada 30 s
    I->>L: playing-now, listens, get-feedback
    I->>G: publishStates (si cambia), publishSceneEvent
  end
  U->>G: botón Me encanta (widget)
  G->>I: acción de widget
  I->>L: feedback/recording-feedback (score 1)
  I-->>G: aviso «Añadida a favoritas: …»
```

La integración es solo nube (`transports: ["cloud"]`): habla con `api.listenbrainz.org` y `coverartarchive.org`, nada
en la red local.

## Instalación

Desde Gladys: **Integraciones → tienda → ListenBrainz → Instalar**. Sigue después la
[documentación de usuario](docs/es.md): perfiles, pestaña Descubrir, token de usuario opcional.

Imagen Docker: `ghcr.io/william-de71/gladys-listenbrainz`, multiarquitectura (amd64/arm64), sin root, sistema de
archivos de solo lectura, etiquetas OCI y el manifiesto en la etiqueta `io.gladysassistant.manifest`.

## Configuración

| Clave           | Tipo     | Notas                                                                                    |
| --------------- | -------- | ---------------------------------------------------------------------------------------- |
| `usernames`     | `string` | obligatorio; separados por comas, puntos y coma o saltos de línea (se permiten espacios) |
| `poll_interval` | `number` | 15–300 s, 30 por defecto                                                                 |
| `language`      | `select` | `auto` (por defecto), `en`, `fr`, `de`, `es`                                             |
| `user_token`    | `secret` | opcional, un UUID de listenbrainz.org/settings; solo para marcar / desmarcar favoritas   |

Clave interna (fuera del esquema): `last_language`.

Acción del manifiesto: `test_connection` (escuchas de cada perfil, dueño del token).

El token se comprueba una vez con `validate-token`; un token rechazado pone el estado de conexión en desconectado con
un mensaje claro, sin token la integración queda en solo lectura. Marcar / desmarcar solo apunta al perfil del dueño
del token (el botón Me encanta solo aparece en ese perfil).

## Funcionamiento

ListenBrainz no tiene API push. Un watcher lee cada perfil por turnos (cada 30 s por defecto), tres llamadas juntas:
`playing-now`, `listens` (10) y `get-feedback` (score 1, 5, con metadatos). Tres más solo cuando algo se ha movido
(nueva escucha, otra canción sonando, nueva favorita, nuevo día) o cada 10 rondas: `listens` desde medianoche (hasta
1000, contador del día), `listen-count` y `get-feedback-for-recordings` (favoritas entre las canciones mostradas). Diez
perfiles cuestan como mucho una petición por segundo, bajo el límite de ListenBrainz (unas 30 por 10 segundos y por
IP); el cliente lee además `X-RateLimit-Remaining` / `X-RateLimit-Reset-In` y espera la ventana antes de agotarla, y
tras un 429. Los widgets y las acciones de escena reutilizan la última instantánea mientras tenga menos de 20 s. Los
dispositivos se publican con `should_poll: false`: el watcher es el único temporizador, y los estados solo se publican
cuando cambian.

Errores: ListenBrainz responde `{ code, error }` con un estado real: 404 usuario desconocido, 401 token incorrecto, 429
límite alcanzado. Un 5xx, un fallo de red y la página HTML «Verifying your browser» que el proxy de MetaBrainz sirve a
veces en lugar del JSON se reintentan una vez, y luego se indican como «no disponible» hasta la ronda siguiente. Un
204 de las estadísticas significa «todavía no calculadas» (se calculan una vez al día).

## Desarrollo

```bash
npm install
npm run format:check
npm run lint
npm test
npx github:GladysAssistant/integration-store . --skip-image-check
docker build -t gladys-listenbrainz .
```

Node 22 o superior. Las pruebas (`node --test`) nunca tocan la red. Además de las pruebas unitarias:

- `test/structure.test.js` compara los identificadores externos, los campos de función que compara la pestaña
  Descubrir y cada clave del manifiesto con `test/fixtures/discovery.baseline.json` (versión 0.1.0): los usuarios
  existentes nunca tienen que recrear un dispositivo;
- `test/i18n.test.js` comprueba los cuatro idiomas (manifiesto, textos, documentación, README) y valida los contenidos
  de widget en cada uno;
- `test/release.test.js` cubre el script de release (versión, changelog, subida de versión).

`gladys_version` es `>=5.3.0` (widgets, disparadores y acciones de escena, `source: "devices"`, reproducción actual
musical y palabras clave del catálogo de Gladys 5.3).

## Release y convención de commits

Las releases son automáticas. Cada push a `main` lanza el workflow Release:

```mermaid
flowchart LR
  P[push a main] --> C[CI: formato, lint, pruebas, controles de la tienda, build docker]
  C --> V{commits desde el último tag}
  V -- "solo docs, chore, ci, test, refactor, build" --> N[sin release]
  V -- "feat / fix / perf / breaking" --> B[build y push de la imagen X.Y.Z + latest]
  B --> K[verificación: pull anónimo amd64 + arm64, validador de la tienda, topic]
  K --> R["commit chore(release): X.Y.Z + tag vX.Y.Z (push atómico)"]
  R --> GR[GitHub Release = sección del CHANGELOG]
```

- Los commits y títulos de PR siguen [Conventional Commits](https://www.conventionalcommits.org/es/), en inglés,
  escritos para el usuario: se convierten en las líneas del changelog. `feat` → minor, `fix` / `perf` → patch, `!` o
  `BREAKING CHANGE:` → major (minor por debajo de 1.0.0).
- `CHANGELOG.md` se genera en la release: nunca editarlo a mano.
- La imagen se publica y se verifica **antes** de que el manifiesto en `main` anuncie la nueva versión.
- Ejecución manual (Actions → Release → Run workflow): `release-as` fuerza una versión, `dry-run` solo muestra la
  versión y las notas.
- **Rama protegida**: los rulesets exigen una pull request en `main` y bloquean los tags `v*`; solo pasan el
  mantenedor y las deploy keys. La release hace push con la deploy key del entorno `release` (secreto
  `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución desde otra rama nunca la obtiene. `build.yml` y
  `github-release.yml` no arrancan con un tag: la release los llama, o lánzalos a mano (Actions → Run workflow, con
  `version` para la imagen) para terminar una release.

## Solución de problemas

| Síntoma                                    | Causa probable                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| «ListenBrainz rechaza el token de usuario» | token mal copiado o restablecido: vuelve a copiarlo desde tus ajustes de ListenBrainz, o vacíalo |
| Falta un perfil en Descubrir               | el nombre de usuario no existe en ListenBrainz (ver los registros de la integración)             |
| No pasa nada mientras escuchas             | el reproductor no envía «sonando ahora»: mira tu perfil de ListenBrainz mientras suena           |
| Tops «todavía no calculadas»               | ListenBrainz calcula las estadísticas una vez al día: espera al próximo cálculo                  |
| Nombres o resúmenes en inglés              | ajusta **Idioma de los textos**, o abre una vez un widget de ListenBrainz                        |

Registros detallados: variable de entorno `DEBUG=gladys-integration-sdk` en el contenedor.

## Contribuir

Issues y pull requests bienvenidas: informes de error con la versión de Gladys, la de la integración y los registros
([plantillas de issue](.github/ISSUE_TEMPLATE)). Problemas de seguridad: ver [SECURITY.md](SECURITY.md).

## Licencia

[Apache-2.0](LICENSE) — ver [NOTICE](NOTICE).

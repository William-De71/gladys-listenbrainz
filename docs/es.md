# ListenBrainz

Esta integración lleva tus **escuchas de ListenBrainz** a Gladys: lo que estás escuchando ahora mismo, tus escuchas, escenas que reaccionan a la música y tres widgets para el panel.

[ListenBrainz](https://listenbrainz.org/) es el historial de escucha libre y gratuito de la fundación MetaBrainz (la de MusicBrainz). Tus reproductores le envían cada canción que suena: Navidrome, Jellyfin, Plex, Funkwhale, Pano Scrobbler en Android, Web Scrobbler en el navegador, Spotify mediante el conector de ListenBrainz y muchos más. Sea cual sea el reproductor: si tus escuchas llegan a tu perfil de ListenBrainz, Gladys las ve.

Sin clave de API ni suscripción: los perfiles de ListenBrainz son públicos, leerlos es gratis.

> Integración comunitaria, no afiliada a la fundación MetaBrainz.

## Configuración

### 1. Enviar tus escuchas a ListenBrainz

Inicia sesión en [ListenBrainz](https://listenbrainz.org/) con una cuenta de MusicBrainz (gratuita) y conecta tus reproductores: la página [Add data](https://listenbrainz.org/add-data/) los enumera. Comprueba que tus canciones aparecen en tu perfil de ListenBrainz antes de seguir.

### 2. Rellenar la integración

| Campo                    | Para qué sirve                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| **Perfiles a seguir**    | nombres de usuario de ListenBrainz (los de las cuentas de MusicBrainz), separados por comas (10 como máximo)   |
| **Intervalo de lectura** | 30 segundos por defecto (15 a 300): es lo rápido que reaccionan las escenas                                    |
| **Idioma de los textos** | nombres de los dispositivos y resúmenes de escenas; _Automático_ sigue tu panel en cuanto se muestra un widget |
| **Token de usuario**     | opcional, solo para marcar favoritas desde Gladys (ver el paso 4)                                              |

Guarda. El botón **Probar la conexión** lee cada perfil (con su número de escuchas) y comprueba el token de usuario.

### 3. Añadir los dispositivos

En la pestaña **Descubrir**, cada perfil seguido aparece como un dispositivo «ListenBrainz – _nombre_». Añádelo y asígnale una habitación. Los widgets y las escenas funcionan también sin dispositivo, pero elegir un perfil en sus ajustes pasa por la lista de dispositivos.

### 4. Añadir tu token de usuario (opcional)

Solo para **marcar o desmarcar favoritas** desde Gladys (botón del widget, acciones de escena), en tu propio perfil:

1. abre tus [ajustes de ListenBrainz](https://listenbrainz.org/settings/);
2. copia el **token de usuario** (36 caracteres, como `0a1b2c3d-…`);
3. pégalo en el campo **Token de usuario** y guarda. La pantalla de configuración muestra «token de _nombre_».

El token da acceso de escritura a tu cuenta de ListenBrainz: mantenlo en privado. Para dejar de usarlo, vacía el campo; para revocarlo, restablécelo en tus ajustes de ListenBrainz.

## ¿Vienes de Last.fm?

ListenBrainz puede importar todo tu historial de Last.fm y seguir añadiendo tus nuevos scrobbles: consulta [Importing data from Last.fm](https://listenbrainz.org/import-data/). Antes de importar, desmarca «Hide recent listening information» en los ajustes de privacidad de Last.fm. Si la importación se atasca, exporta tus scrobbles en CSV y envíalos con un script comunitario como [listenbrainz-csv-upload](https://github.com/ggfevans/listenbrainz-csv-upload). Compara después el número de escuchas en ambos lados.

## El dispositivo de un perfil

| Función                                         | Valor                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Escuchando**                                  | 1 mientras suena una canción, 0 si no                                                 |
| **Canción actual o última**                     | «Artista – Canción»; conserva la última canción cuando se deja de escuchar            |
| **Escuchas de hoy**                             | desde medianoche, en la zona horaria de Gladys (contadas hasta 1000)                  |
| **Escuchas en total**                           | desde la creación de la cuenta                                                        |
| **Título**, **Artista**, **Álbum**, **Portada** | la canción que suena (funciones de música de Gladys 5.3), vacías cuando no suena nada |

Título, artista, álbum y portada aparecen en la caja «Dispositivos de la habitación». No hay duración ni posición, y la caja de música del panel no ofrece el perfil: no es un reproductor controlable. La portada de una canción que suena solo aparece si el reproductor envía su publicación de MusicBrainz.

El historial se conserva: la caja «Gráfico» del panel muestra tu semana de escucha, y las escenas habituales sobre un valor de dispositivo funcionan («más de 100 escuchas hoy»…).

## Disparadores de escena

En el editor de escenas, bajo **ListenBrainz**:

| Disparador                          | Se activa cuando…                                                                         | Filtros         |
| ----------------------------------- | ----------------------------------------------------------------------------------------- | --------------- |
| **ListenBrainz: nueva canción**     | un perfil empieza a reproducir una canción                                                | perfil, artista |
| **ListenBrainz: inicio de escucha** | un perfil empieza a escuchar tras una pausa                                               | perfil          |
| **ListenBrainz: fin de escucha**    | no suena nada desde hace dos lecturas seguidas                                            | perfil          |
| **ListenBrainz: canción favorita**  | un perfil marca una canción como favorita (en ListenBrainz o en un reproductor conectado) | perfil, artista |

Se pasan a las acciones de la escena: nombre de usuario, artista, canción, álbum, favorita, enlace de MusicBrainz y un **resumen** listo para enviar; para «fin de escucha», la duración de la sesión (minutos) y el número de canciones reproducidas.

Ejemplos:

- **Inicio de escucha** → atenuar el salón y encender el amplificador;
- **Fin de escucha** → apagar el amplificador;
- **Nueva canción**, artista «Daft Punk» → luces de discoteca.

Conviene saber:

- El filtro **Artista** compara el nombre **exactamente** como lo envió tu reproductor, mayúsculas incluidas («Daft Punk», no «daft punk»).
- ListenBrainz no envía nada por sí mismo: la integración lee los perfiles cada 30 segundos por defecto, así que una escena reacciona en unos segundos o medio minuto.
- «Escuchando» se basa en el «sonando ahora» que envía tu reproductor. ListenBrainz lo olvida cuando la canción debería haber terminado: un reproductor que no lo envía nunca aparece escuchando, solo aparecen sus escuchas.
- Al arrancar la integración, una sesión ya en curso no activa «Inicio de escucha»; solo cuenta la canción siguiente.
- La misma canción reproducida dos veces seguidas cuenta una sola vez.

## Acciones de escena

| Acción                                    | Resultado                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------------------------- |
| **ListenBrainz: qué está sonando**        | escuchando (sí/no), artista, canción, álbum, favorita, enlace, hora, resumen           |
| **ListenBrainz: estadísticas de escucha** | escuchas de hoy y en total, artista / álbum / canción favoritos de un periodo, resumen |
| **ListenBrainz: marcar como favorita**    | añade una canción a las favoritas de la cuenta del token de usuario                    |
| **ListenBrainz: quitar de favoritas**     | la quita                                                                               |

Para marcar o desmarcar: deja **artista y canción vacíos** para apuntar a la canción que suena (o la última escuchada) de tu perfil, o rellénalos (se aceptan variables de escena): ListenBrainz busca entonces la canción en MusicBrainz. Ambas acciones necesitan el token de usuario.

## Widgets del panel

| Widget                            | Contenido                                                                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **ListenBrainz sonando ahora**    | portada, canción, artista y álbum, escuchas de hoy y en total, estado, botón **Me encanta** (tu perfil)                               |
| **ListenBrainz últimas escuchas** | las últimas canciones con sus portadas; la que suena y las favoritas van marcadas                                                     |
| **ListenBrainz tops**             | artistas, álbumes (en cuadrícula de portadas) o canciones favoritos de esta semana, este mes, este año, los anteriores, desde siempre |

![El widget «ListenBrainz sonando ahora» (portada, escuchas de hoy y en total, botón Me encanta), junto a «ListenBrainz últimas escuchas» (las últimas canciones, la que suena y las favoritas marcadas) y «ListenBrainz tops» (álbumes favoritos del mes en cuadrícula de portadas), con un perfil y portadas inventados — ilustración generada, no una captura de pantalla](https://raw.githubusercontent.com/William-De71/gladys-listenbrainz/main/docs/assets/widgets.es.png)

Cada widget se ajusta a un perfil (vacío = el primer perfil seguido). El widget «sonando ahora» se actualiza en cuanto empieza una nueva canción.

Las portadas vienen del [Cover Art Archive](https://coverartarchive.org/), para las canciones que ListenBrainz reconoció en MusicBrainz. ListenBrainz calcula las estadísticas de los tops una vez al día: una cuenta nueva muestra «todavía no calculadas» durante un tiempo.

## Solución de problemas

| Síntoma                                    | Causa probable                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| «ListenBrainz rechaza el token de usuario» | token mal copiado o restablecido: vuelve a copiarlo desde tus ajustes de ListenBrainz, o vacía el campo       |
| Falta un perfil en Descubrir               | el nombre de usuario no existe en ListenBrainz (ver los registros de la integración)                          |
| No pasa nada mientras escuchas             | el reproductor no envía «sonando ahora»: mira tu perfil de ListenBrainz mientras suena una canción            |
| Falta el botón Me encanta                  | el widget muestra otro perfil que el del token de usuario                                                     |
| «no encuentra esta canción en MusicBrainz» | una canción escrita en una acción de favorita que MusicBrainz no conoce: revisa la ortografía, o déjala vacía |

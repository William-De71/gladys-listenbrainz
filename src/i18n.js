// -----------------------------------------------------------------------------
// Texts of the integration, in English, French, German and Spanish (English
// fallback).
//
// The manifest carries its own labels; these are the texts the code writes at
// runtime: device and feature names, widget contents, scene summaries,
// messages of the Configuration screen.
// -----------------------------------------------------------------------------

const LANGUAGES = ['en', 'fr', 'de', 'es'];

const TEXTS = {
  // devices
  deviceName: {
    en: 'ListenBrainz – {user}',
    fr: 'ListenBrainz – {user}',
    de: 'ListenBrainz – {user}',
    es: 'ListenBrainz – {user}',
  },
  featurePlaying: { en: 'Listening', fr: 'En écoute', de: 'Hört gerade', es: 'Escuchando' },
  featureNowPlaying: {
    en: 'Current or last track',
    fr: 'Titre en cours ou dernier titre',
    de: 'Aktueller oder letzter Titel',
    es: 'Canción actual o última',
  },
  featureToday: {
    en: 'Listens today',
    fr: 'Écoutes du jour',
    de: 'Wiedergaben heute',
    es: 'Escuchas de hoy',
  },
  featureTotal: {
    en: 'Total listens',
    fr: 'Écoutes au total',
    de: 'Wiedergaben insgesamt',
    es: 'Escuchas en total',
  },
  featureMusicTitle: { en: 'Title', fr: 'Titre', de: 'Titel', es: 'Título' },
  featureMusicArtist: { en: 'Artist', fr: 'Artiste', de: 'Interpret', es: 'Artista' },
  featureMusicAlbum: { en: 'Album', fr: 'Album', de: 'Album', es: 'Álbum' },
  featureMusicArtwork: { en: 'Cover', fr: 'Pochette', de: 'Cover', es: 'Portada' },

  // widgets
  listening: { en: 'Listening now', fr: 'En écoute', de: 'Hört gerade', es: 'Escuchando' },
  stopped: { en: 'Not listening', fr: 'À l’arrêt', de: 'Pausiert', es: 'Sin reproducir' },
  status: { en: 'Status', fr: 'État', de: 'Status', es: 'Estado' },
  lastPlayed: {
    en: 'Last played',
    fr: 'Dernière écoute',
    de: 'Zuletzt gehört',
    es: 'Última escucha',
  },
  loved: { en: 'Loved', fr: 'Coup de cœur', de: 'Lieblingstitel', es: 'Favorita' },
  yes: { en: 'Yes', fr: 'Oui', de: 'Ja', es: 'Sí' },
  today: { en: 'Today', fr: 'Aujourd’hui', de: 'Heute', es: 'Hoy' },
  total: { en: 'Total', fr: 'Au total', de: 'Insgesamt', es: 'En total' },
  love: { en: 'Love', fr: 'J’aime', de: 'Lieben', es: 'Me encanta' },
  unlove: { en: 'Unlove', fr: 'Je n’aime plus', de: 'Nicht mehr lieben', es: 'Ya no me encanta' },
  openListenBrainz: {
    en: 'Open on ListenBrainz',
    fr: 'Voir sur ListenBrainz',
    de: 'Auf ListenBrainz öffnen',
    es: 'Abrir en ListenBrainz',
  },
  nowBadge: { en: 'Now', fr: 'En cours', de: 'Jetzt', es: 'Ahora' },
  lovedBadge: { en: '♥', fr: '♥', de: '♥', es: '♥' },
  plays: { en: '{n} plays', fr: '{n} écoutes', de: '{n}× gehört', es: '{n} escuchas' },
  recentOf: {
    en: 'Recent tracks of {user}',
    fr: 'Écoutes récentes de {user}',
    de: 'Zuletzt gehört von {user}',
    es: 'Escuchas recientes de {user}',
  },
  topOf: {
    en: '{kind} of {user} · {period}',
    fr: '{kind} de {user} · {period}',
    de: '{kind} von {user} · {period}',
    es: '{kind} de {user} · {period}',
  },
  topArtists: { en: 'Top artists', fr: 'Top artistes', de: 'Top-Künstler', es: 'Top artistas' },
  topAlbums: { en: 'Top albums', fr: 'Top albums', de: 'Top-Alben', es: 'Top álbumes' },
  topTracks: { en: 'Top tracks', fr: 'Top titres', de: 'Top-Titel', es: 'Top canciones' },
  period_this_week: {
    en: 'this week',
    fr: 'cette semaine',
    de: 'diese Woche',
    es: 'esta semana',
  },
  period_week: {
    en: 'last week',
    fr: 'semaine dernière',
    de: 'letzte Woche',
    es: 'semana pasada',
  },
  period_this_month: { en: 'this month', fr: 'ce mois-ci', de: 'diesen Monat', es: 'este mes' },
  period_month: { en: 'last month', fr: 'mois dernier', de: 'letzter Monat', es: 'mes pasado' },
  period_quarter: {
    en: 'last quarter',
    fr: 'trimestre dernier',
    de: 'letztes Quartal',
    es: 'trimestre pasado',
  },
  period_half_yearly: {
    en: 'last half-year',
    fr: 'semestre dernier',
    de: 'letztes Halbjahr',
    es: 'semestre pasado',
  },
  period_this_year: { en: 'this year', fr: 'cette année', de: 'dieses Jahr', es: 'este año' },
  period_year: { en: 'last year', fr: 'année dernière', de: 'letztes Jahr', es: 'año pasado' },
  period_all_time: {
    en: 'all time',
    fr: 'depuis toujours',
    de: 'gesamte Zeit',
    es: 'desde siempre',
  },
  nothingYet: {
    en: '{user} has not listened to anything yet.',
    fr: '{user} n’a encore rien écouté.',
    de: '{user} hat noch nichts gehört.',
    es: '{user} aún no ha escuchado nada.',
  },
  emptyChart: {
    en: 'Nothing to show for this period yet.',
    fr: 'Rien à afficher pour cette période pour l’instant.',
    de: 'Für diesen Zeitraum gibt es noch nichts anzuzeigen.',
    es: 'Todavía no hay nada que mostrar para este periodo.',
  },
  statsNotReady: {
    en: 'ListenBrainz has not computed these statistics yet (it does so once a day).',
    fr: 'ListenBrainz n’a pas encore calculé ces statistiques (il le fait une fois par jour).',
    de: 'ListenBrainz hat diese Statistiken noch nicht berechnet (das geschieht einmal am Tag).',
    es: 'ListenBrainz todavía no ha calculado estas estadísticas (lo hace una vez al día).',
  },
  noUser: {
    en: 'No ListenBrainz profile is configured: add one in the integration settings.',
    fr: 'Aucun profil ListenBrainz n’est configuré : ajoutez-en un dans les réglages de l’intégration.',
    de: 'Kein ListenBrainz-Profil konfiguriert: Füge eines in der Konfiguration der Integration hinzu.',
    es: 'No hay ningún perfil de ListenBrainz configurado: añade uno en la configuración de la integración.',
  },
  unknownUser: {
    en: 'The ListenBrainz profile "{user}" does not exist.',
    fr: 'Le profil ListenBrainz « {user} » n’existe pas.',
    de: 'Das ListenBrainz-Profil „{user}“ existiert nicht.',
    es: 'El perfil de ListenBrainz «{user}» no existe.',
  },
  unavailable: {
    en: 'ListenBrainz is not answering right now.',
    fr: 'ListenBrainz ne répond pas pour le moment.',
    de: 'ListenBrainz antwortet gerade nicht.',
    es: 'ListenBrainz no responde en este momento.',
  },
  ago_now: { en: 'just now', fr: 'à l’instant', de: 'gerade eben', es: 'ahora mismo' },
  ago_minutes: { en: '{n} min ago', fr: 'il y a {n} min', de: 'vor {n} Min.', es: 'hace {n} min' },
  ago_hours: { en: '{n} h ago', fr: 'il y a {n} h', de: 'vor {n} Std.', es: 'hace {n} h' },
  ago_days: { en: '{n} d ago', fr: 'il y a {n} j', de: 'vor {n} T.', es: 'hace {n} d' },

  // widget actions and love / unlove
  lovedToast: {
    en: 'Loved: {track}',
    fr: 'Ajouté aux coups de cœur : {track}',
    de: 'Zu den Lieblingstiteln hinzugefügt: {track}',
    es: 'Añadida a favoritas: {track}',
  },
  unlovedToast: {
    en: 'No longer loved: {track}',
    fr: 'Retiré des coups de cœur : {track}',
    de: 'Aus den Lieblingstiteln entfernt: {track}',
    es: 'Quitada de favoritas: {track}',
  },
  noToken: {
    en: 'Enter your ListenBrainz user token in the integration settings first.',
    fr: 'Renseignez d’abord votre jeton utilisateur ListenBrainz dans les réglages de l’intégration.',
    de: 'Gib zuerst dein ListenBrainz-Benutzertoken in der Konfiguration der Integration ein.',
    es: 'Introduce primero tu token de usuario de ListenBrainz en la configuración de la integración.',
  },
  notFoundOnMusicBrainz: {
    en: 'ListenBrainz does not know this track in MusicBrainz: {track}.',
    fr: 'ListenBrainz ne trouve pas ce titre dans MusicBrainz : {track}.',
    de: 'ListenBrainz kennt diesen Titel in MusicBrainz nicht: {track}.',
    es: 'ListenBrainz no encuentra esta canción en MusicBrainz: {track}.',
  },

  // scene summaries
  summaryPlaying: {
    en: '{user} is listening to {track}.',
    fr: '{user} écoute {track}.',
    de: '{user} hört {track}.',
    es: '{user} está escuchando {track}.',
  },
  summaryLast: {
    en: '{user} is not listening; last track: {track}.',
    fr: '{user} n’écoute rien ; dernier titre : {track}.',
    de: '{user} hört gerade nichts; letzter Titel: {track}.',
    es: '{user} no está escuchando nada; última canción: {track}.',
  },
  summaryNothing: {
    en: '{user} has no track yet.',
    fr: '{user} n’a encore aucun titre.',
    de: '{user} hat noch keinen Titel.',
    es: '{user} todavía no tiene ninguna canción.',
  },
  summaryTrackStarted: {
    en: '{user} is listening to {track}.',
    fr: '{user} écoute {track}.',
    de: '{user} hört {track}.',
    es: '{user} está escuchando {track}.',
  },
  summaryListeningStarted: {
    en: '{user} started listening: {track}.',
    fr: '{user} a commencé à écouter : {track}.',
    de: '{user} hat angefangen zu hören: {track}.',
    es: '{user} ha empezado a escuchar: {track}.',
  },
  summaryListeningStopped: {
    en: '{user} stopped listening after {minutes} min ({count} tracks).',
    fr: '{user} a arrêté d’écouter après {minutes} min ({count} titres).',
    de: '{user} hat nach {minutes} Min. aufgehört zu hören ({count} Titel).',
    es: '{user} ha dejado de escuchar tras {minutes} min ({count} canciones).',
  },
  summaryLoved: {
    en: '{user} loved {track}.',
    fr: '{user} a aimé {track}.',
    de: '{user} liebt {track}.',
    es: 'A {user} le encanta {track}.',
  },
  summaryStats: {
    en: '{user}: {today} listens today, {total} in total. Top artist ({period}): {artist}.',
    fr: '{user} : {today} écoutes aujourd’hui, {total} au total. Artiste préféré ({period}) : {artist}.',
    de: '{user}: {today} Wiedergaben heute, {total} insgesamt. Top-Künstler ({period}): {artist}.',
    es: '{user}: {today} escuchas hoy, {total} en total. Artista favorito ({period}): {artist}.',
  },

  // configuration screen
  reachable: {
    en: 'ListenBrainz answers. No profile followed yet.',
    fr: 'ListenBrainz répond. Aucun profil suivi pour l’instant.',
    de: 'ListenBrainz antwortet. Noch kein Profil abonniert.',
    es: 'ListenBrainz responde. Todavía no sigues ningún perfil.',
  },
  profileOk: {
    en: '{user}: OK, {count} listens',
    fr: '{user} : OK, {count} écoutes',
    de: '{user}: OK, {count} Wiedergaben',
    es: '{user}: OK, {count} escuchas',
  },
  profileError: {
    en: '{user}: {error}',
    fr: '{user} : {error}',
    de: '{user}: {error}',
    es: '{user}: {error}',
  },
  tokenOf: {
    en: 'User token of {user}',
    fr: 'Jeton utilisateur de {user}',
    de: 'Benutzertoken von {user}',
    es: 'Token de usuario de {user}',
  },
  tokenNotFollowed: {
    en: 'the token belongs to {user}, who is not among the followed profiles: add it to love tracks from the widget',
    fr: 'le jeton appartient à {user}, qui n’est pas parmi les profils suivis : ajoutez-le pour aimer des titres depuis le widget',
    de: 'das Token gehört {user}, der nicht unter den abonnierten Profilen ist: Füge ihn hinzu, um Titel im Widget zu lieben',
    es: 'el token pertenece a {user}, que no está entre los perfiles seguidos: añádelo para marcar canciones desde el widget',
  },

  // connection status
  statusReadOnly: {
    en: 'Connected to ListenBrainz. Add your user token to love tracks.',
    fr: 'Connecté à ListenBrainz. Ajoutez votre jeton utilisateur pour aimer des titres.',
    de: 'Mit ListenBrainz verbunden. Füge dein Benutzertoken hinzu, um Titel zu lieben.',
    es: 'Conectado a ListenBrainz. Añade tu token de usuario para marcar canciones como favoritas.',
  },
  statusLinked: {
    en: 'Connected to ListenBrainz, token of {user}.',
    fr: 'Connecté à ListenBrainz, jeton de {user}.',
    de: 'Mit ListenBrainz verbunden, Token von {user}.',
    es: 'Conectado a ListenBrainz, token de {user}.',
  },
  statusInvalidToken: {
    en: 'ListenBrainz refuses the user token: copy it again from your ListenBrainz settings, or empty the field.',
    fr: 'ListenBrainz refuse le jeton utilisateur : recopiez-le depuis vos réglages ListenBrainz, ou videz le champ.',
    de: 'ListenBrainz lehnt das Benutzertoken ab: Kopiere es erneut aus deinen ListenBrainz-Einstellungen oder leere das Feld.',
    es: 'ListenBrainz rechaza el token de usuario: vuelve a copiarlo desde tus ajustes de ListenBrainz, o vacía el campo.',
  },
  statusNoProfile: {
    en: 'Enter at least one ListenBrainz profile in the integration settings.',
    fr: 'Renseignez au moins un profil ListenBrainz dans les réglages de l’intégration.',
    de: 'Gib mindestens ein ListenBrainz-Profil in der Konfiguration der Integration ein.',
    es: 'Introduce al menos un perfil de ListenBrainz en la configuración de la integración.',
  },
  statusUnreachable: {
    en: 'ListenBrainz cannot be reached; retrying.',
    fr: 'ListenBrainz est injoignable ; nouvel essai en cours.',
    de: 'ListenBrainz ist nicht erreichbar; neuer Versuch läuft.',
    es: 'No se puede contactar con ListenBrainz; reintentando.',
  },
};

/**
 * @description Whether a language is one of the integration.
 * @param {unknown} language - The language.
 * @returns {boolean} True for en, fr, de, es.
 * @example
 * isLanguage('de'); // -> true
 */
function isLanguage(language) {
  return LANGUAGES.includes(language);
}

/**
 * @description Pick a text in a language (English fallback), with `{name}`
 * substitutions.
 * @param {string} key - The TEXTS key.
 * @param {string} language - The language.
 * @param {object} [values] - The substitutions.
 * @returns {string} The text.
 * @example
 * t('summaryPlaying', 'fr', { user: 'rob', track: 'Daft Punk – One More Time' });
 */
function t(key, language, values = {}) {
  const entry = TEXTS[key];
  if (!entry) {
    return key;
  }
  const template = entry[language] ?? entry.en;
  return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

/**
 * @description The text in every language, for a multi-language message.
 * @param {string} key - The TEXTS key.
 * @param {object|Function} [values] - The substitutions, or
 * `(language) => substitutions` when they depend on the language.
 * @returns {{ en: string, fr: string, de: string, es: string }} The message.
 * @example
 * all('statusLinked', { user: 'rob' });
 */
function all(key, values = {}) {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      t(key, language, typeof values === 'function' ? values(language) : values),
    ]),
  );
}

/**
 * @description "12 min ago" for an instant.
 * @param {number} instant - The instant, in ms.
 * @param {number} now - Now, in ms.
 * @param {string} language - The language.
 * @returns {string} The relative time.
 * @example
 * ago(Date.now() - 600000, Date.now(), 'en'); // -> '10 min ago'
 */
function ago(instant, now, language) {
  const minutes = Math.max(0, Math.floor((now - instant) / 60000));
  if (minutes < 1) {
    return t('ago_now', language);
  }
  if (minutes < 60) {
    return t('ago_minutes', language, { n: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t('ago_hours', language, { n: hours });
  }
  return t('ago_days', language, { n: Math.floor(hours / 24) });
}

export { LANGUAGES, TEXTS, isLanguage, t, all, ago };

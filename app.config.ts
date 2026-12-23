// Configurazione di Expo. I colori di splash, sfondo e barre di sistema vengono da design/tokens.json:
// anche la parte nativa ha una sola fonte. I font sono inclusi nell'app con il plugin expo-font
// (gli stessi file e pesi di src/theme/font.ts; un test controlla che le due liste coincidano).
import type { ExpoConfig } from 'expo/config';

import token from './design/tokens.json';

export const fileDeiFont = [
  'node_modules/@expo-google-fonts/saira-semi-condensed/900Black/SairaSemiCondensed_900Black.ttf',
  'node_modules/@expo-google-fonts/barlow/500Medium/Barlow_500Medium.ttf',
  'node_modules/@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf',
  'node_modules/@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf',
  'node_modules/@expo-google-fonts/barlow/800ExtraBold/Barlow_800ExtraBold.ttf',
];

const sfondo = token.colore.sfondo.valore;
const sfondoProfondo = token.colore['sfondo-profondo'].valore;
const oro = token.colore.oro.valore;

const config: ExpoConfig = {
  name: 'Galluccio Parrucchieri',
  slug: 'galluccio-parrucchieri',
  version: '0.2.0',
  // Verticale e orizzontale, su telefono e tablet: le schermate si adattano a ogni larghezza
  // (DESIGN.md, "Larghezze") e bloccarle in verticale toglierebbe l'agenda larga all'iPad.
  orientation: 'default',
  // Icona di iPhone e di base: logo completo su nero, senza trasparenza (T1-04, `npm run icone`).
  icon: './assets/images/icon.png',
  scheme: 'galluccioparrucchieri',
  // Tema unico scuro: l'app ignora il tema chiaro del sistema.
  userInterfaceStyle: 'dark',
  // Fondo della finestra nativa (expo-system-ui): niente lampi bianchi tra le schermate.
  backgroundColor: sfondo,
  ios: {
    // App vera per iPad, non quella dell'iPhone ingrandita. Per l'App Store servono anche le
    // schermate dell'iPad.
    supportsTablet: true,
    infoPlist: {
      // L'app è solo in italiano: anche i testi di sistema dentro l'app (il tasto "Fine" sopra la
      // tastiera dei numeri, i menu di copia e incolla) in italiano, non in inglese (prova 0.2.0, P14).
      CFBundleDevelopmentRegion: 'it',
    },
  },
  android: {
    adaptiveIcon: {
      // Logo completo su nero (T1-04), dentro la zona sicura: immagini generate da `npm run icone`.
      backgroundColor: sfondoProfondo,
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    allowBackup: false,
    // "Aggiungi al calendario" su Android apre il modulo di sistema, che non chiede permessi
    // (src/lib/calendario): i permessi che il plugin di expo-calendar aggiunge si tolgono.
    // Permessi che qualche libreria aggiunge al manifest ma che l'app non usa: tolti, così Google
    // Play e la scheda "Sicurezza dei dati" non li vedono. Il calendario passa dal modulo di
    // sistema (T2-09); finestre sopra le altre app e memoria esterna non servono.
    blockedPermissions: [
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
    // Firebase (FCM) per le notifiche push su Android: il file google-services.json è una variabile
    // di tipo file di EAS (`GOOGLE_SERVICES_JSON`), mai in git. Senza, Android non riceve il token.
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
    backgroundColor: sfondoProfondo,
  },
  plugins: [
    // Niente pagina /_sitemap con l'elenco di tutte le rotte nelle build e sul sito.
    ['expo-router', { sitemap: false }],
    [
      'expo-splash-screen',
      {
        // Solo il colore: da Android 12 il sistema mostra comunque un'icona al centro,
        // quindi l'immagine è trasparente. Il logo animato arriva con l'apertura (PR 15).
        backgroundColor: sfondoProfondo,
        image: './assets/images/splash-trasparente.png',
        imageWidth: 200,
      },
    ],
    ['expo-status-bar', { style: 'light' }],
    ['expo-font', { fonts: fileDeiFont }],
    'expo-sqlite',
    [
      'expo-image-picker',
      {
        // Solo foto, solo dal gestionale (la foto di un barbiere). Niente microfono: il plugin di
        // partenza aggiunge RECORD_AUDIO su Android, che l'app non usa (dichiarazioni degli store).
        photosPermission:
          'Serve per scegliere dalla galleria la foto di un barbiere, che i clienti vedono nell’app.',
        cameraPermission:
          'Serve per scattare la foto di un barbiere, che i clienti vedono nell’app.',
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        // Icona piccola della barra di Android: il logo bianco su trasparente (lo stesso dell'icona
        // monocromatica), tinto con l'oro del marchio.
        icon: './assets/images/android-icon-monochrome.png',
        color: oro,
        defaultChannel: 'appuntamenti',
      },
    ],
    [
      'expo-calendar',
      {
        // Da iOS 17 il modulo del calendario non chiede permessi (src/lib/calendario); il permesso
        // "solo aggiunta" evita comunque nel progetto la chiave dell'accesso completo (T2-09).
        writeOnlyAccess: true,
        writeOnlyCalendarPermission:
          'Serve per aggiungere i tuoi appuntamenti al calendario. L’app non legge i tuoi eventi.',
        // Con iOS 16 il modulo vuole il permesso del calendario, chiesto al tocco con questo testo.
        calendarPermission:
          'Serve per aggiungere i tuoi appuntamenti al calendario. L’app non legge i tuoi eventi.',
        // Il plugin scrive comunque la chiave dei promemoria: l'app non li usa.
        remindersPermission: 'Questa app non accede ai tuoi promemoria.',
      },
    ],
  ],
  // Progetto EAS (T1-02) per il token di Expo Push Service (T2-01): non è un segreto, si passa con
  // la variabile `EAS_PROJECT_ID`, in `.env.local` in locale e tra le variabili del progetto su EAS
  // per le build nel cloud. Senza, le notifiche push non si registrano e il resto dell'app funziona.
  ...(process.env.EAS_PROJECT_ID
    ? { extra: { eas: { projectId: process.env.EAS_PROJECT_ID } } }
    : {}),
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;

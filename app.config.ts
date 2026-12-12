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

const config: ExpoConfig = {
  name: 'Galluccio Parrucchieri',
  slug: 'galluccio-parrucchieri',
  version: '0.1.0',
  orientation: 'portrait',
  // Icona di iPhone e di base: logo completo su nero, senza trasparenza (T1-04, `npm run icone`).
  icon: './assets/images/icon.png',
  scheme: 'galluccioparrucchieri',
  // Tema unico scuro: l'app ignora il tema chiaro del sistema.
  userInterfaceStyle: 'dark',
  // Fondo della finestra nativa (expo-system-ui): niente lampi bianchi tra le schermate.
  backgroundColor: sfondo,
  android: {
    package: 'it.galluccioparrucchieri.provaapp',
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
    blockedPermissions: ['android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR'],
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
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;

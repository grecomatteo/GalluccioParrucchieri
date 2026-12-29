// Configurazione di Expo. I colori di splash, sfondo e barre di sistema vengono da design/tokens.json:
// anche la parte nativa ha una sola fonte. I font sono inclusi nell'app con il plugin expo-font
// (gli stessi file e pesi di src/theme/font.ts; un test controlla che le due liste coincidano). Quelli del
// testo sono in assets/font: li prepara scripts/font.js perché le lettere stiano al centro della riga.
import { withGradleProperties, type ConfigPlugin } from 'expo/config-plugins';
import type { ExpoConfig } from 'expo/config';

import token from './design/tokens.json';

export const fileDeiFont = [
  'node_modules/@expo-google-fonts/saira-semi-condensed/900Black/SairaSemiCondensed_900Black.ttf',
  'assets/font/Barlow_500Medium.ttf',
  'assets/font/Barlow_600SemiBold.ttf',
  'assets/font/Barlow_700Bold.ttf',
  'assets/font/Barlow_800ExtraBold.ttf',
];

const sfondo = token.colore.sfondo.valore;
const sfondoProfondo = token.colore['sfondo-profondo'].valore;
const oro = token.colore.oro.valore;

/** Un testo solo per i due usi: i plugin di fotocamera e foto scrivono la stessa chiave di iOS. */
const testoFotocamera =
  'Serve per leggere il QR del premio di un cliente e per scattare le foto dei barbieri, dei lavori e dei prodotti del salone.';

/**
 * Spegne il lettore di documenti di Google, che expo-camera accende di partenza su Android: l'app
 * legge solo i QR, e una libreria in meno è un dato in meno da dichiarare a Google Play. Vale solo se il
 * modulo si compila dai sorgenti: per questo sta in `buildFromSource` nel package.json.
 */
const senzaLettoreDocumenti: ConfigPlugin = (c) =>
  withGradleProperties(c, (g) => {
    const key = 'expo.camera.document-scanner-enabled';
    g.modResults = g.modResults.filter((r) => r.type !== 'property' || r.key !== key);
    g.modResults.push({ type: 'property', key, value: 'false' });
    return g;
  });

// Aggiornamenti rapidi (docs/guida/rilascio.md): solo con il progetto EAS. Senza, come in sviluppo e
// sul sito, sono spenti e l'app usa sempre il codice della build. L'app parte con quello che ha,
// scarica in sottofondo e lo usa all'apertura dopo: l'avvio non aspetta mai la rete.
const idProgetto = process.env.EAS_PROJECT_ID;

const config: ExpoConfig = {
  name: 'Galluccio Parrucchieri',
  slug: 'galluccio-parrucchieri',
  version: '0.5.2',
  runtimeVersion: { policy: 'fingerprint' },
  updates: idProgetto
    ? {
        url: `https://u.expo.dev/${idProgetto}`,
        checkAutomatically: 'ON_LOAD',
        fallbackToCacheTimeout: 0,
      }
    : { enabled: false },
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
    // Solo la cifratura di iOS (CryptoKit per la sessione salvata, HTTPS): niente dichiarazione
    // sull'esportazione. Senza, App Store Connect lo chiede a mano a ogni build di TestFlight.
    config: { usesNonExemptEncryption: false },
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
        // Solo foto, solo dal gestionale (barbieri, lavori, prodotti). Niente microfono: il plugin di
        // partenza aggiunge RECORD_AUDIO su Android, che l'app non usa (dichiarazioni degli store).
        photosPermission:
          'Serve per scegliere dalla galleria le foto dei barbieri, dei lavori e dei prodotti, che i clienti vedono nell’app.',
        cameraPermission: testoFotocamera,
        microphonePermission: false,
      },
    ],
    [
      'expo-camera',
      { cameraPermission: testoFotocamera, microphonePermission: false, recordAudioAndroid: false },
    ],
    senzaLettoreDocumenti as unknown as string,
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

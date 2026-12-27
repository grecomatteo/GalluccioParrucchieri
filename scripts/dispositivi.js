// L'elenco unico dei dispositivi su cui si prova ogni schermata (npm run schermate, in CI a ogni PR).
// Copre i casi limite veri, non un campione: il telefono più stretto in commercio e il più grande,
// Android economici con densità basse, pieghevoli aperti e chiusi, tablet in verticale e girati,
// il telefono girato con la tacca di lato, la tastiera aperta, il testo di sistema ingrandito fino
// al massimo, lo zoom del browser al 200% e al 400%, il sito su finestre strette e su schermi larghi.
//
// Ogni voce:
// - `larghezza`, `altezza`: la finestra in punti (CSS px), come la vede l'app;
// - `scala`: pixel per punto (densità dello schermo);
// - `telefono`: schermo che si tocca (aree toccabili da 44 punti, nessun mouse);
// - `margini`: le zone di sistema in punti (barra di stato, tacca o Dynamic Island, barra dei gesti
//   o dei tre tasti, tacca di lato col telefono girato). Il browser non le ha: le simula lo script,
//   e controlla che il contenuto che scorre non ci passi sotto (DESIGN.md, "Zone di sistema");
// - `scalaTesto`: dimensione del testo scelta nelle impostazioni del telefono (1 = normale);
// - `tastiera`: altezza della tastiera aperta; si provano solo le schermate con un campo, con il
//   primo campo attivo, e il campo deve restare visibile sopra la tastiera.
//
// Un dispositivo nuovo si aggiunge qui, con il motivo: vale subito per tutte le schermate.
'use strict';

const dispositivi = [
  // Telefoni in verticale, dal più stretto al più grande.
  {
    nome: 'pieghevole-chiuso',
    descrizione: 'Galaxy Z Fold chiuso: lo schermo di telefono più stretto in commercio',
    larghezza: 280,
    altezza: 653,
    scala: 3,
    telefono: true,
    margini: { alto: 24, basso: 48 },
  },
  {
    nome: 'telefono-piccolo',
    descrizione: 'iPhone SE (1ª generazione), 320 punti: la larghezza minima di WCAG 1.4.10',
    larghezza: 320,
    altezza: 568,
    scala: 2,
    telefono: true,
    margini: { alto: 20 },
  },
  {
    nome: 'android-economico',
    descrizione: 'Android economico con i tre tasti in basso, densità 1,5',
    larghezza: 360,
    altezza: 640,
    scala: 1.5,
    telefono: true,
    margini: { alto: 24, basso: 48 },
  },
  {
    nome: 'iphone-se',
    descrizione: 'iPhone SE (2ª e 3ª generazione), con il tasto Home',
    larghezza: 375,
    altezza: 667,
    scala: 2,
    telefono: true,
    margini: { alto: 20 },
  },
  {
    nome: 'telefono',
    descrizione: 'iPhone con la tacca (13, 14, 15, 16)',
    larghezza: 390,
    altezza: 844,
    scala: 3,
    telefono: true,
    margini: { alto: 47, basso: 34 },
  },
  {
    nome: 'android',
    descrizione: 'Pixel 6 con la barra dei gesti',
    larghezza: 412,
    altezza: 915,
    scala: 2.625,
    telefono: true,
    margini: { alto: 40, basso: 24 },
  },
  {
    nome: 'telefono-grande',
    descrizione: 'iPhone Pro Max con la Dynamic Island',
    larghezza: 440,
    altezza: 956,
    scala: 3,
    telefono: true,
    margini: { alto: 62, basso: 34 },
  },

  // Telefoni con impostazioni che cambiano lo spazio.
  {
    nome: 'testo-grande',
    descrizione: 'iPhone con il testo di sistema al 200% (il massimo di Android)',
    larghezza: 390,
    altezza: 844,
    scala: 3,
    telefono: true,
    margini: { alto: 47, basso: 34 },
    scalaTesto: 2,
  },
  {
    nome: 'piccolo-testo-grande',
    descrizione: 'telefono da 320 punti con il testo al 200%: il posto più stretto per una parola',
    larghezza: 320,
    altezza: 568,
    scala: 2,
    telefono: true,
    margini: { alto: 20 },
    scalaTesto: 2,
  },
  {
    nome: 'testo-massimo',
    descrizione: 'iPhone SE con le dimensioni di accessibilità al massimo (310%)',
    larghezza: 375,
    altezza: 667,
    scala: 2,
    telefono: true,
    margini: { alto: 20 },
    scalaTesto: 3.1,
  },
  {
    nome: 'tastiera',
    descrizione: 'iPhone SE con la tastiera aperta sul primo campo',
    larghezza: 375,
    altezza: 667,
    scala: 2,
    telefono: true,
    margini: { alto: 20 },
    tastiera: 260,
  },

  // Telefoni girati: la tacca o la fotocamera finiscono di lato.
  {
    nome: 'telefono-orizzontale',
    descrizione: 'iPhone girato, con la tacca a sinistra e la barra Home in basso',
    larghezza: 844,
    altezza: 390,
    scala: 3,
    telefono: true,
    margini: { basso: 21, sinistra: 47, destra: 47 },
  },
  {
    nome: 'telefono-grande-orizzontale',
    descrizione:
      'iPhone Pro Max girato: oltre 900 punti, barra in alto con la Dynamic Island di lato',
    larghezza: 956,
    altezza: 440,
    scala: 3,
    telefono: true,
    margini: { basso: 21, sinistra: 62, destra: 62 },
  },
  {
    nome: 'android-orizzontale',
    descrizione: 'Android economico girato, con i tre tasti a destra',
    larghezza: 640,
    altezza: 360,
    scala: 1.5,
    telefono: true,
    margini: { alto: 24, destra: 48 },
  },

  // Pieghevoli aperti e tablet.
  {
    nome: 'pieghevole-aperto',
    descrizione: 'Galaxy Z Fold aperto, quasi quadrato: appena sotto lo schermo largo',
    larghezza: 882,
    altezza: 1104,
    scala: 2,
    telefono: true,
    margini: { alto: 24, basso: 24 },
  },
  {
    nome: 'ipad-mini',
    descrizione: 'iPad mini in verticale con il testo di sistema al 200%',
    larghezza: 744,
    altezza: 1133,
    scala: 2,
    telefono: true,
    margini: { alto: 24, basso: 20 },
    scalaTesto: 2,
  },
  {
    nome: 'tablet',
    descrizione: 'iPad Air in verticale',
    larghezza: 820,
    altezza: 1180,
    scala: 2,
    telefono: true,
    margini: { alto: 24, basso: 20 },
  },
  {
    nome: 'tablet-orizzontale',
    descrizione: 'iPad Air girato: schermo largo, barra in alto',
    larghezza: 1180,
    altezza: 820,
    scala: 2,
    telefono: true,
    margini: { alto: 24, basso: 20 },
  },
  {
    nome: 'tablet-android-orizzontale',
    descrizione: 'tablet Android economico girato, con i tre tasti in basso',
    larghezza: 1280,
    altezza: 800,
    scala: 1.5,
    telefono: true,
    margini: { alto: 24, basso: 48 },
  },

  // Sito su computer.
  {
    nome: 'finestra-stretta',
    descrizione: 'computer con la finestra del browser stretta, col mouse',
    larghezza: 500,
    altezza: 800,
    scala: 1,
    telefono: false,
  },
  {
    nome: 'computer',
    descrizione: 'portatile',
    larghezza: 1440,
    altezza: 900,
    scala: 1,
    telefono: false,
  },
  {
    nome: 'computer-largo',
    descrizione: 'monitor da 27 pollici',
    larghezza: 2560,
    altezza: 1440,
    scala: 1,
    telefono: false,
  },
  {
    nome: 'zoom-200',
    descrizione: 'computer da 1280 × 800 con lo zoom al 200% (WCAG 1.4.4, testo ingrandito)',
    larghezza: 640,
    altezza: 400,
    scala: 2,
    telefono: false,
  },
  {
    nome: 'zoom-400',
    descrizione: 'computer da 1280 × 1024 con lo zoom al 400% (WCAG 1.4.10, riflusso)',
    larghezza: 320,
    altezza: 256,
    scala: 4,
    telefono: false,
  },
  {
    nome: 'telefono-zoom-200',
    descrizione:
      'sito su un telefono da 390 × 844 con lo zoom del browser al 200%: 195 punti, sotto ogni ' +
      'telefono vero (report di prova 0.2.0, P4: la barra del riepilogo copriva Conferma)',
    larghezza: 195,
    altezza: 422,
    scala: 6,
    telefono: true,
  },
];

module.exports = { dispositivi };

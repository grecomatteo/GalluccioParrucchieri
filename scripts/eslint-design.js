// Regole di lint del design system: fuori da src/theme/ niente valori visivi scritti a mano.
// Colori, font, misure del testo, spazi, raggi, durate e opacità arrivano dal tema (`import { tema } from '@/theme'`).
// Un'eccezione vera si scrive riga per riga, con il motivo dopo "--":
//   // eslint-disable-next-line no-restricted-syntax -- l'SVG del marchio Google ha i suoi quattro colori
// Il test scripts/__tests__/eslint-design.test.js prova ogni regola su file di esempio.
'use strict';

const COLORE = /^(#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|(rgba?|hsla?)\(.*)$/;

// Proprietà di stile che vogliono un valore del tema e non un numero.
const SPAZI =
  '^(margin|padding)(Top|Bottom|Left|Right|Horizontal|Vertical|Start|End|Block|Inline)?$|^(gap|rowGap|columnGap)$';
const RAGGI =
  '^border(TopLeft|TopRight|BottomLeft|BottomRight|TopStart|TopEnd|BottomStart|BottomEnd)?Radius$';
const DURATE = '^(duration|delay)$';

// I componenti di base: le sole cartelle di src/components/ dove un pezzo si disegna da zero. Tutto il
// resto (schermate, src/lib e le cartelle delle funzioni: agenda, clienti, prenotazione...) li usa. Una
// cartella nuova è una funzione finché non la si aggiunge qui, e il test chiede di spiegarla nella
// guida docs/guida/componenti.md: così un doppione si nota prima che entri.
const componentiDiBase = [
  'accessibilita',
  'apertura',
  'attesa-lunga',
  'avanzamento-passi',
  'avatar',
  'avviso',
  'azione-testo',
  'barra-alta',
  'barra-laterale',
  'barra-menu',
  'barra-riepilogo',
  'campo',
  'campo-codice',
  'campo-prezzo',
  'campo-suggerimenti',
  'card',
  'card-evidenziata',
  'card-valori',
  'carta-fedelta',
  'casella',
  'elenco-riordinabile',
  'errore-campo',
  'errore-sezione',
  'foto',
  'gruppo-scelte',
  'icona',
  'interruttore',
  'intervallo-date',
  'intestazione',
  'logo',
  'marchio',
  'mini-calendario',
  'modulo',
  'pannello',
  'pillola',
  'primo-posto',
  'pulsante',
  'pulsante-accesso',
  'pulsante-icona',
  'pulsante-nuovo',
  'qr',
  'regolatore',
  'riga',
  'riga-posto-libero',
  'riga-scelta',
  'riga-selezionabile',
  'scelta-barbiere',
  'schermata-testata',
  'segmenti',
  'segnala',
  'sezione',
  'skeleton',
  'tessera',
  'tessera-giorno',
  'tessera-numero',
  'tessera-orario',
  'testata',
  'testo',
  'titolo-pagina',
  'vetro',
  'zona-sicura',
];

const messaggio = (cosa) =>
  `${cosa}: usa il tema (\`import { tema } from '@/theme'\`), vedi docs/guida/design-system.md.`;

const usaIlPezzo = (cosa, pezzo) =>
  `${cosa}: usa ${pezzo}, vedi "Quale pezzo uso" in docs/guida/componenti.md.`;

// L'apostrofo dei testi è quello curvo. Gli errori per chi sviluppa (`throw`) non si leggono nell'app.
const DRITTO = '/[a-zà-ùA-ZÀ-Ù](\\u0027|&apos;)([a-zà-ùA-ZÀ-Ù]|\\s|$)/';
const nonErrore = ':not(ThrowStatement *):not(ImportDeclaration *)';

const regoleDesign = {
  'no-restricted-syntax': [
    'error',
    {
      selector: `Literal[value=${COLORE}]`,
      message: messaggio('Colore scritto a mano'),
    },
    {
      selector: `TemplateElement[value.raw=${COLORE}]`,
      message: messaggio('Colore scritto a mano'),
    },
    {
      selector:
        'ObjectExpression > Property[key.name=/^(fontFamily|fontSize|lineHeight|fontWeight|letterSpacing)$/]',
      message: messaggio('Font, misura o interlinea del testo scritti a mano (usa propsTesto)'),
    },
    {
      selector: `Property[key.name=/${SPAZI}/] > Literal[raw=/^[0-9.]+$/][raw!='0'], Property[key.name=/${SPAZI}/] > UnaryExpression > Literal[raw=/^[0-9.]+$/]`,
      message: messaggio('Spazio scritto a mano'),
    },
    {
      selector: `Property[key.name=/${RAGGI}/] > Literal[raw=/^[0-9.]+$/][raw!='0']`,
      message: messaggio('Raggio scritto a mano'),
    },
    {
      selector: `Property[key.name=/${DURATE}/] > Literal[raw=/^[0-9.]+$/][raw!='0']`,
      message: messaggio('Durata scritta a mano'),
    },
    {
      // 0 e 1 (nascosto, visibile) restano ammessi; le vie di mezzo sono gli stati di tema.opacita.
      selector: `Property[key.name='opacity'] Literal[raw=/^0?\\.[0-9]+$/]`,
      message: messaggio('Opacità scritta a mano'),
    },
    {
      // react-native-web non traduce accessibilityState: sul sito lo stato andrebbe perso.
      selector: 'JSXAttribute[name.name="accessibilityState"]',
      message:
        'accessibilityState non arriva al sito: usa aria-checked, aria-selected, aria-busy, aria-disabled o aria-expanded (vedi src/components/accessibilita/).',
    },
    {
      selector: [
        `Literal[value=${DRITTO}]${nonErrore}`,
        `JSXText[raw=${DRITTO}]`,
        `TemplateElement[value.raw=${DRITTO}]${nonErrore}`,
      ].join(', '),
      message: 'Apostrofo dritto in un testo: si scrive ’ (DESIGN.md, Testi).',
    },
  ],
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['phosphor-react-native', 'phosphor-react-native/*'],
          message:
            "Le icone passano dal componente Icona (src/components/icona/): l'import diretto porterebbe nel pacchetto tutte le icone.",
        },
      ],
    },
  ],
};

// Fuori dai componenti di base non si ridisegna un pezzo che c'è già.
const regolePezzi = {
  'no-restricted-syntax': [
    ...regoleDesign['no-restricted-syntax'],
    {
      selector:
        'ObjectExpression:has(Property[key.name="borderRadius"]):has(Property[key.name=/^padding/]):has(Property[key.name="backgroundColor"] MemberExpression[property.name=/^superficie/])',
      message: usaIlPezzo('Riquadro disegnato a mano', '`Card`'),
    },
    {
      selector: 'Property[key.name=/^border(Bottom|Top)Width$/]',
      message: usaIlPezzo('Separatore disegnato a mano', '`Riga`, `RigaDiElenco` o `RigaDoppia`'),
    },
    {
      selector:
        'JSXOpeningElement[name.name="Titolo"] > JSXAttribute[name.name="livello"][value.value=/^(m|l)$/]',
      message: usaIlPezzo('Titolo di pagina messo a mano', '`Intestazione`'),
    },
    {
      selector: 'JSXOpeningElement[name.name="Titoletto"]',
      message: usaIlPezzo('Titolo di un gruppo messo a mano', '`Sezione misura="gruppo"`'),
    },
    {
      selector: 'JSXOpeningElement[name.name="Pillola"] > JSXAttribute[name.name="selezionata"]',
      message: usaIlPezzo('Scelta tra pillole fatta a mano', '`FilaPillole`'),
    },
    {
      selector:
        'JSXElement[openingElement.name.name="AvvisoInLinea"] > JSXExpressionContainer > MemberExpression[object.name="errori"]',
      message: usaIlPezzo('Errore di un campo nel riquadro della pagina', '`ErroreCampo`'),
    },
    {
      selector:
        'JSXElement[openingElement.name.name="ModuloGestionale"] > JSXElement[openingElement.name.name=/^(ErroreSezione|GruppoSkeleton)$/]',
      message: usaIlPezzo('Attesa di una pagina fatta a mano', '`AttesaPagina`'),
    },
  ],
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        ...regoleDesign['no-restricted-imports'][1].patterns,
        {
          group: ['react-native'],
          importNames: [
            'Pressable',
            'TouchableOpacity',
            'TouchableHighlight',
            'TouchableWithoutFeedback',
            'Button',
            'Switch',
            'TextInput',
            'Modal',
            'ActivityIndicator',
          ],
          message: usaIlPezzo(
            'Controllo fatto da zero',
            '`Pulsante`, `PulsanteIcona`, `Pillola`, `AzioneTesto`, `Riga`, `Card`, `Campo`, `Interruttore`, `PannelloDalBasso` o `Skeleton`',
          ),
        },
      ],
    },
  ],
};

const dovunque = {
  files: ['src/**/*.{js,jsx,ts,tsx}'],
  ignores: [
    'src/theme/**',
    'src/**/__tests__/**',
    'src/**/*.test.{ts,tsx}',
    'src/lib/database.types.ts',
  ],
};

module.exports = {
  regoleDesign,
  componentiDiBase,
  // Dove valgono: il codice dell'app, tranne il tema stesso, i test e il componente Icona per le icone.
  // I componenti di base disegnano i pezzi: per loro valgono solo le regole sui valori.
  configurazioneDesign: [
    { ...dovunque, rules: regolePezzi },
    {
      files: componentiDiBase.map((nome) => `src/components/${nome}/**/*.{ts,tsx}`),
      rules: regoleDesign,
    },
    {
      // Mostra anche i pezzi da soli, senza la pagina intorno.
      files: ['src/components/catalogo/**'],
      rules: regoleDesign,
    },
    {
      files: ['src/components/icona/**/*.{ts,tsx}'],
      rules: { 'no-restricted-imports': 'off' },
    },
  ],
};

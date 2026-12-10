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

const messaggio = (cosa) =>
  `${cosa}: usa il tema (\`import { tema } from '@/theme'\`), vedi docs/guida/design-system.md.`;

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
      selector: `Property[key.name='opacity'] > Literal[raw=/^0?\\.[0-9]+$/]`,
      message: messaggio('Opacità scritta a mano'),
    },
    {
      // react-native-web non traduce accessibilityState: sul sito lo stato andrebbe perso.
      selector: 'JSXAttribute[name.name="accessibilityState"]',
      message:
        'accessibilityState non arriva al sito: usa aria-checked, aria-selected, aria-busy, aria-disabled o aria-expanded (vedi src/components/accessibilita/).',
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

module.exports = {
  regoleDesign,
  // Dove valgono: il codice dell'app, tranne il tema stesso, i test e il componente Icona per le icone.
  configurazioneDesign: [
    {
      files: ['src/**/*.{js,jsx,ts,tsx}'],
      // segnaposto.tsx: schermate provvisorie senza grafica, tolte dalle PR 10 e 13 della tappa 1.
      ignores: [
        'src/components/segnaposto.tsx',
        'src/theme/**',
        'src/**/__tests__/**',
        'src/**/*.test.{ts,tsx}',
        'src/lib/database.types.ts',
      ],
      rules: regoleDesign,
    },
    {
      files: ['src/components/icona/**/*.{ts,tsx}'],
      rules: { 'no-restricted-imports': 'off' },
    },
  ],
};

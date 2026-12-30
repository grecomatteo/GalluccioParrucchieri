// Pagina HTML di base del sito (solo web, generata con l'export statico). Qui stanno le cose che
// valgono per ogni pagina e che React Native non può dire: la lingua, il tema scuro del browser e
// l'anello del fuoco da tastiera del design system (DESIGN.md, "Mouse e tastiera").
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// Solo i token, non `@/theme`: questa pagina si genera fuori dall'app e il tema porta con sé
// React Native, che qui romperebbe l'iniezione di script, stili e font nella pagina.
import { attesaSicurezzaMs } from '@/lib/avvio/scelta';
import { token } from '@/theme/token';

const colore = (nome: keyof typeof token.colore) => token.colore[nome].valore;
const colori = {
  sfondo: colore('sfondo'),
  testo: colore('testo'),
  oro: colore('oro'),
  suOro: colore('su-oro'),
  bordoForte: colore('bordo-forte'),
};
const anello = token.misura['anello-fuoco'];
const distacco = token.misura['distacco-anello-fuoco'];

// Anello di 2 in `testo`, staccato di 3, solo quando si arriva con la tastiera: mai oro, che
// resta per l'azione. Selezione in oro e barre di scorrimento sottili, come nel design.
const stileDiBase = `
html, body { background-color: ${colori.sfondo}; color-scheme: dark; }
:focus { outline: none; }
:focus-visible { outline: ${anello}px solid ${colori.testo}; outline-offset: ${distacco}px; }
::selection { background-color: ${colori.oro}; color: ${colori.suOro}; }
* { scrollbar-width: thin; scrollbar-color: ${colori.bordoForte} ${colori.sfondo}; }
/* Se il JavaScript non parte (rete, browser vecchio, errore), il marchio iniziale si toglie da sola. */
[data-testid="apertura"] { animation: via-apertura 0s ${attesaSicurezzaMs}ms forwards; }
@keyframes via-apertura { to { visibility: hidden; pointer-events: none; } }
`;

export default function Html({ children }: PropsWithChildren) {
  // Script, stili di react-native-web e font dell'app: li prepara Expo e vanno messi qui, come
  // nella pagina di base di Expo Router (SDK 58). Senza, il sito resta HTML fermo e senza font.
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();
  return (
    <html {...htmlAttributes} lang="it">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content={colori.sfondo} />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: stileDiBase }} />
        {/* Senza JavaScript l'apertura non partirebbe mai: si toglie, e resta la pagina. */}
        <noscript>
          <style>{'[data-testid="apertura"] { display: none !important; }'}</style>
        </noscript>
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}

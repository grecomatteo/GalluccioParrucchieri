import { ServerDocument } from 'expo-router/build/server/ServerDocument';
import type { ReactElement } from 'react';

import Html from '@/app/+html';
import { tema } from '@/theme';
import { temaNavigazione } from '@/theme/navigazione';

// react-dom non ha i tipi nella repo: serve solo qui, per scrivere la pagina in una stringa.
const { renderToStaticMarkup } = jest.requireActual<{
  renderToStaticMarkup: (elemento: ReactElement) => string;
}>('react-dom/server');

describe('pagina HTML del sito', () => {
  const html = renderToStaticMarkup(
    <Html>
      <div />
    </Html>,
  );

  it('è in italiano e con il tema scuro del browser', () => {
    expect(html).toContain('<html lang="it">');
    expect(html).toContain('<meta name="color-scheme" content="dark"/>');
    expect(html).toContain(`<meta name="theme-color" content="${tema.colori.sfondo}"/>`);
  });

  it('mette nella pagina script, stili e font preparati da Expo (senza, il sito non parte)', () => {
    const conRisorse = renderToStaticMarkup(
      <ServerDocument
        data={{
          headNodes: [<style key="s" id="expo-generated-fonts" />],
          bodyNodes: [<script key="j" src="/entry.js" />],
          htmlAttributes: {},
          bodyAttributes: {},
        }}
      >
        <Html>
          <div />
        </Html>
      </ServerDocument>,
    );
    expect(conRisorse).toMatch(/<head>[\s\S]*<style id="expo-generated-fonts"><\/style><\/head>/);
    expect(conRisorse).toMatch(/<body><div><\/div><script src="\/entry.js"><\/script><\/body>/);
    expect(conRisorse).toContain('<html lang="it">');
  });

  it("l'anello del fuoco da tastiera è quello del design system, mai oro", () => {
    expect(html).toContain(
      `:focus-visible { outline: 2px solid ${tema.colori.testo}; outline-offset: 3px; }`,
    );
    expect(html).not.toMatch(new RegExp(`outline:[^;]*${tema.colori.oro}`));
  });
});

describe('tema del navigatore', () => {
  it('ha i colori dei token e nessun fondo chiaro', () => {
    expect(temaNavigazione.dark).toBe(true);
    expect(temaNavigazione.colors).toEqual({
      primary: tema.colori.oro,
      background: tema.colori.sfondo,
      card: tema.colori.sfondo,
      text: tema.colori.testo,
      border: tema.colori.bordo,
      notification: tema.colori.pericolo,
    });
  });

  it('usa il font del testo, senza grassetti finti', () => {
    for (const voce of Object.values(temaNavigazione.fonts)) {
      expect(voce.fontFamily).toMatch(/Barlow/);
      expect(voce.fontWeight).toBe('normal');
    }
  });
});

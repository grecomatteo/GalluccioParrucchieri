import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { tema, fasciaDiLarghezza, propsTesto, riduzioneTitolo, type NomeStile } from '@/theme';
import { coloreValido, contrasto, inCammello } from '@/theme/conversioni';
import { token } from '@/theme/token';

const radice = join(__dirname, '..', '..', '..');

describe('colori', () => {
  it('ogni colore dei token esiste nel tema con lo stesso valore, in un formato valido', () => {
    for (const [nome, voce] of Object.entries(token.colore)) {
      const colore = tema.colori[inCammello(nome) as keyof typeof tema.colori];
      expect({ nome, colore }).toEqual({ nome, colore: voce.valore });
      expect({ nome, valido: coloreValido(colore) }).toEqual({ nome, valido: true });
    }
  });

  // La tabella dei colori di DESIGN.md dichiara il contrasto sul fondo: qui si ricalcola.
  const righe = readFileSync(join(radice, 'DESIGN.md'), 'utf8')
    .split('\n')
    .map((riga) => /^\| `([a-z-]+)` +\| `(#[0-9A-F]{6})` +\| ([\d,]+):1/.exec(riga))
    .filter((trovato): trovato is RegExpExecArray => trovato !== null);

  it('la tabella di DESIGN.md elenca i colori principali', () => {
    expect(righe.map((r) => r[1])).toEqual(
      expect.arrayContaining(['bordo-forte', 'testo', 'testo-secondario', 'testo-tenue', 'oro']),
    );
  });

  it.each(righe.map((r) => [r[1] ?? '', r[2] ?? '', r[3] ?? ''] as const))(
    '%s: valore e contrasto dichiarati in DESIGN.md sono quelli veri',
    (nome, valore, dichiarato) => {
      const colore = tema.colori[inCammello(nome) as keyof typeof tema.colori];
      expect(colore).toBe(valore);
      const vero = contrasto(colore, tema.colori.sfondo);
      expect(vero).toBeCloseTo(Number(dichiarato.replace(',', '.')), 1);
    },
  );

  it.each(['oro', 'testo'] as const)(
    'le icone sul vetro si leggono (3:1) anche con %s pieno che passa sotto',
    (sotto) => {
      const [r = 0, g = 0, b = 0, a = 1] = (tema.colori.vetro.match(/[\d.]+/g) ?? []).map(Number);
      const fondo = [1, 3, 5].map((i) => parseInt(tema.colori[sotto].slice(i, i + 2), 16));
      const misto = [r, g, b]
        .map((v, i) => Math.round(v * a + (fondo[i] ?? 0) * (1 - a)))
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('');
      expect(contrasto(tema.colori.testo, `#${misto}`)).toBeGreaterThanOrEqual(3);
    },
  );

  // Testo normale almeno 4,5:1, elementi grafici (contorni) almeno 3:1 (WCAG 2.1 AA).
  it.each([
    ['testo', 'sfondo', 4.5],
    ['testo', 'superficie', 4.5],
    ['testoSecondario', 'sfondo', 4.5],
    ['testoSecondario', 'superficie', 4.5],
    ['testoTenue', 'sfondo', 4.5],
    ['testoTenue', 'superficie', 4.5],
    ['oro', 'sfondo', 4.5],
    ['oro', 'superficie', 4.5],
    ['suOro', 'oro', 4.5],
    ['suOroSecondario', 'oro', 4.5],
    ['suChiaro', 'testo', 4.5],
    ['suChiaroSecondario', 'testo', 4.5],
    ['pericolo', 'sfondo', 4.5],
    ['pericolo', 'superficie', 4.5],
    ['pericolo', 'pericoloSfondo', 4.5],
    // Blocchi dell'agenda: futuro su superficie-alta, scritte delle pause su sfondo-profondo.
    ['testo', 'superficieAlta', 4.5],
    ['testoSecondario', 'superficieAlta', 4.5],
    ['testoTenue', 'sfondoProfondo', 4.5],
    ['oro', 'sfondoProfondo', 4.5],
    ['bordoForte', 'sfondo', 3],
    ['bordoForte', 'superficie', 3],
  ] as const)('%s su %s ha contrasto almeno %s:1', (primo, secondo, minimo) => {
    expect(contrasto(tema.colori[primo], tema.colori[secondo])).toBeGreaterThanOrEqual(minimo);
  });
});

describe('stili di testo', () => {
  const nomi = Object.keys(tema.testo) as NomeStile[];
  const titoliGrandi: NomeStile[] = ['titoloXl', 'titoloL', 'titoloM'];

  it('su Android la riga è quella del font, senza lo spazio in più che abbassa il testo', () => {
    const conSistema = (sistema: 'ios' | 'android' | 'web') => {
      let stile = {};
      jest.isolateModules(() => {
        jest.requireActual('react-native').Platform.OS = sistema;
        stile = jest.requireActual('@/theme/testo').testo.pulsante.stile;
      });
      return stile;
    };
    expect(conSistema('android')).toHaveProperty('includeFontPadding', false);
    expect(conSistema('ios')).not.toHaveProperty('includeFontPadding');
    expect(conSistema('web')).not.toHaveProperty('includeFontPadding');
  });

  it('ci sono tutti gli stili della tabella di DESIGN.md', () => {
    expect(nomi.sort()).toEqual(
      [
        'titoloXl',
        'titoloL',
        'titoloM',
        'titoloS',
        'numero',
        'riga',
        'pulsante',
        'pulsanteGrande',
        'corpo',
        'secondario',
        'nomeInFila',
        'blocco',
        'bloccoDettaglio',
        'etichetta',
      ].sort(),
    );
  });

  it.each(nomi)('%s: misura dai token, mai sotto il minimo', (nome) => {
    const { stile } = tema.testo[nome];
    expect(stile.fontSize).toBeGreaterThanOrEqual(token.testo.minimo.misura);
  });

  it.each(nomi)("%s: l'interlinea in punti rispetta il rapporto dei token", (nome) => {
    const voce = (token.testo as unknown as Record<string, { interlinea?: number }>)[
      nome.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)
    ];
    const { stile } = tema.testo[nome];
    if (voce?.interlinea === undefined) {
      expect(stile.lineHeight).toBeUndefined();
    } else {
      expect(
        Math.abs((stile.lineHeight ?? 0) - (stile.fontSize ?? 0) * voce.interlinea),
      ).toBeLessThanOrEqual(0.5);
    }
  });

  // React Native fa crescere misura e interlinea insieme con il testo di sistema, fino al tetto.
  // Qui si simula quello che disegna il telefono con la scala 1, 1,3 e 2.
  it.each([1, 1.3, 2])('con il testo di sistema a %s le righe non si sovrappongono', (scala) => {
    for (const nome of nomi) {
      const { stile, scalaMassima } = tema.testo[nome];
      const fattore = Math.min(scala, scalaMassima ?? Infinity);
      const misura = (stile.fontSize ?? 0) * fattore;
      const interlinea = (stile.lineHeight ?? misura) * fattore;
      // I titoli hanno l'interlinea stretta per scelta (0,88–0,92), il testo almeno 1,4.
      const minimo = nome.startsWith('titolo') ? 0.85 : 1;
      expect({ nome, rapporto: interlinea / misura >= minimo - 0.02 }).toEqual({
        nome,
        rapporto: true,
      });
    }
  });

  it('solo i titoli grandi hanno un tetto, ed è il 130%', () => {
    for (const nome of nomi) {
      const props = propsTesto(nome);
      if (titoliGrandi.includes(nome)) {
        expect(props).toMatchObject({ maxFontSizeMultiplier: 1.3 });
      } else {
        expect(props).not.toHaveProperty('maxFontSizeMultiplier');
      }
    }
  });

  it('titoli ed etichetta sono in maiuscolo con textTransform, il testo no', () => {
    expect(tema.testo.titoloM.stile.textTransform).toBe('uppercase');
    expect(tema.testo.etichetta.stile.textTransform).toBe('uppercase');
    expect(tema.testo.corpo.stile.textTransform).toBeUndefined();
  });

  it('converte la spaziatura in punti', () => {
    expect(tema.testo.titoloM.stile.letterSpacing).toBe(-0.46);
    expect(tema.testo.etichetta.stile.letterSpacing).toBe(2.4);
    expect(tema.testo.corpo.stile.letterSpacing).toBeUndefined();
  });

  it('i titoli usano il font dei titoli, il resto quello del testo', () => {
    // In Jest la piattaforma è iOS: nomi PostScript.
    expect(tema.testo.titoloXl.stile.fontFamily).toBe('SairaSemiCondensed-Black');
    expect(tema.testo.numero.stile.fontFamily).toBe('SairaSemiCondensed-Black');
    expect(tema.testo.riga.stile.fontFamily).toBe('Barlow-ExtraBold');
    expect(tema.testo.corpo.stile.fontFamily).toBe('Barlow-Medium');
    expect(tema.testo.etichetta.stile.fontFamily).toBe('Barlow-Bold');
    for (const nome of nomi) expect(tema.testo[nome].stile).not.toHaveProperty('fontWeight');
  });
});

describe('spazi, raggi, misure, movimento, ombre, opacità', () => {
  it('riprende i valori dei token', () => {
    expect(tema.spazio.margineSchermata).toBe(token.spazio['margine-schermata']);
    expect(tema.spazio.scala).toEqual(token.spazio.scala);
    expect(tema.raggio.pannello).toBe(token.raggio.pannello);
    expect(tema.misura.areaToccabileMinima).toBe(44);
    expect(tema.misura.pulsantePrincipale).toBeGreaterThanOrEqual(tema.misura.areaToccabileMinima);
    expect(tema.logo.benvenuto).toEqual({ larghezza: 200 });
    // Quanti timbri servono lo decide il salone nel database: nel codice non c'è.
    expect(tema.cartaFedelta).not.toHaveProperty('timbri');
    expect(tema.cartaFedelta.riflesso.aRiposo).toBe(0.22);
  });

  it('ogni passo con un nome è nella scala degli spazi', () => {
    for (const passo of [
      tema.spazio.xxs,
      tema.spazio.xs,
      tema.spazio.s,
      tema.spazio.m,
      tema.spazio.l,
      tema.spazio.xl,
      tema.spazio.xxl,
    ]) {
      expect(tema.spazio.scala).toContain(passo);
    }
  });

  it('converte curve e durate del movimento', () => {
    expect(tema.movimento.rapido).toBe(150);
    expect(tema.movimento.normale).toBe(250);
    expect(tema.movimento.lento).toBe(400);
    expect(tema.movimento.curva).toEqual([0.2, 0, 0, 1]);
    expect(tema.movimento.apertura.curvaUscita).toEqual([0.65, 0, 0.2, 1]);
    expect(tema.movimento.apertura.durataCompleta).toBe(2880);
    expect(tema.movimento.carta.mollaRilascio).toEqual({ rigidita: 170, smorzamento: 13 });
  });

  it('riprende le opacità degli stati, tutte tra 0 e 1', () => {
    expect(tema.opacita).toEqual({
      disattivato: token.opacita.disattivato,
      premuto: token.opacita.premuto,
      premutoPieno: token.opacita['premuto-pieno'],
      numeroDiSfondo: token.opacita['numero-di-sfondo'],
      timbroDaPrendere: token.opacita['timbro-da-prendere'],
      riflessoFronte: token.opacita['riflesso-fronte'],
      riflessoRetro: token.opacita['riflesso-retro'],
    });
    for (const valore of Object.values(tema.opacita)) {
      expect(valore).toBeGreaterThan(0);
      expect(valore).toBeLessThan(1);
    }
    // Un pulsante pieno premuto si attenua meno di una riga: perderebbe contrasto.
    expect(tema.opacita.premutoPieno).toBeGreaterThan(tema.opacita.premuto);
  });

  it("converte l'ombra del sospeso", () => {
    expect(tema.ombra.sospeso).toEqual([
      { offsetX: 0, offsetY: 12, blurRadius: 30, spreadDistance: 0, color: 'rgba(0,0,0,0.5)' },
    ]);
  });
});

describe('schermi larghi (SW-01)', () => {
  it('riprende i token nuovi del sito', () => {
    expect(tema.colori.oroAcceso).toBe(token.colore['oro-acceso'].valore);
    expect(tema.larghezza.contenuto).toBe(1200);
    expect(tema.larghezza.lettura).toBe(640);
    expect(tema.larghezza.colonnaMedia).toBe(720);
    expect(tema.larghezza.menuInBasso).toBe(560);
    expect(tema.logo.barraAlta).toEqual({ altezza: 56 });
    expect(tema.misura.barraAlta).toBe(84);
    expect(tema.misura.finestra).toBe(480);
    expect(tema.cartaFedelta.larga).toEqual({ larghezza: 420, altezza: 283 });
  });

  it('la lettura sta dentro il contenuto, la colonna media dentro la fascia media', () => {
    expect(tema.larghezza.lettura).toBeLessThan(tema.larghezza.contenuto);
    expect(tema.larghezza.colonnaMedia).toBeLessThan(tema.larghezza.largaDa);
    expect(tema.larghezza.menuInBasso).toBeLessThan(tema.larghezza.mediaDa);
  });

  it('il testo su-oro si legge anche sull’oro acceso', () => {
    expect(contrasto(tema.colori.suOro, tema.colori.oroAcceso)).toBeGreaterThanOrEqual(11.9);
  });

  it('la carta larga ha le stesse proporzioni della carta', () => {
    const { larghezza, altezza } = token['carta-fedelta'];
    expect(tema.cartaFedelta.larga.larghezza / tema.cartaFedelta.larga.altezza).toBeCloseTo(
      larghezza / altezza,
      2,
    );
  });
});

describe('fasce di larghezza', () => {
  it.each([
    [320, 'compatta'],
    [599, 'compatta'],
    [600, 'media'],
    [899, 'media'],
    [900, 'larga'],
    [1440, 'larga'],
  ] as const)('%s punti → %s', (larghezza, fascia) => {
    expect(fasciaDiLarghezza(larghezza)).toBe(fascia);
  });
});

describe('riduzioneTitolo', () => {
  it('le parole unite da uno spazio che non si spezza si misurano insieme', () => {
    expect(riduzioneTitolo('Giovedì 10 dic.', 36, 280)).toBe(1);
    const unite = riduzioneTitolo('Giovedì\u00a010\u00a0dic.', 36, 280);
    expect(unite).toBeLessThan(1);
    expect(unite).toBe(riduzioneTitolo('Giovedìx10xdic.', 36, 280));
  });

  it('1 quando la parola più lunga ci sta', () => {
    expect(riduzioneTitolo('Ciao', 40, 300)).toBe(1);
  });

  it('le lettere larghe contano di più: "MARCO" a 195 punti si riduce (prova 0.2.0, P4)', () => {
    // Stesso numero di lettere: con la M la parola è più larga e il titolo si riduce di più.
    expect(riduzioneTitolo('Ciao, Marco', 56, 155)).toBeLessThan(
      riduzioneTitolo('Ciao, Barco', 56, 155),
    );
  });

  it('il testo di sistema ingrandito riduce di più', () => {
    expect(riduzioneTitolo('Prenota', 40, 200, 2)).toBeLessThan(
      riduzioneTitolo('Prenota', 40, 200, 1),
    );
  });
});

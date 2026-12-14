import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { render, screen } from '@testing-library/react-native';
import { processColor } from 'react-native';

import {
  Logo,
  misuraLogo,
  variantiLogo,
  type PostoLogo,
  type VarianteLogo,
} from '@/components/logo';
import { datiLogo } from '@/components/logo/logo-dati';
import { tema } from '@/theme';

describe('dati del logo', () => {
  it('sono allineati al file SVG di design/logo/', () => {
    expect(() =>
      execFileSync(
        'node',
        [join(__dirname, '..', '..', '..', 'scripts', 'logo-svg.js'), '--controlla'],
        {
          stdio: 'pipe',
        },
      ),
    ).not.toThrow();
  });

  it('hanno i sei gruppi del prototipo, con le lettere del nome una per una', () => {
    expect(Object.keys(datiLogo.gruppi)).toEqual([
      'elementi-1',
      'elementi-2',
      'elementi-3',
      'elementi-4',
      'elementi-5',
      'elementi-6',
    ]);
    expect(datiLogo.gruppi['elementi-2']).toHaveLength(21);
    expect(datiLogo.gruppi['elementi-5']).toHaveLength(3);
  });

  it('ogni riquadro sta dentro il disegno ed è misurato', () => {
    for (const parti of Object.values(datiLogo.gruppi)) {
      for (const { riquadro } of parti) {
        expect(riquadro.larghezza).toBeGreaterThan(0);
        expect(riquadro.altezza).toBeGreaterThan(0);
        expect(riquadro.x).toBeGreaterThanOrEqual(0);
        expect(riquadro.y).toBeGreaterThanOrEqual(0);
        expect(riquadro.x + riquadro.larghezza).toBeLessThanOrEqual(datiLogo.larghezza);
        expect(riquadro.y + riquadro.altezza).toBeLessThanOrEqual(datiLogo.altezza);
      }
    }
  });
});

describe('misuraLogo', () => {
  it.each<[PostoLogo, number, number]>([
    ['apertura', 230, (230 * 632) / 960],
    ['benvenuto', 200, (200 * 632) / 960],
    ['fondoHome', 150, (150 * 632) / 960],
    ['intestazioneHome', (64 * 960) / 632, 64],
    ['barraAlta', (56 * 960) / 632, 56],
  ])('%s: %d × %d, nelle proporzioni del disegno', (posto, larghezza, altezza) => {
    const misura = misuraLogo(posto);
    expect(misura.larghezza).toBeCloseTo(larghezza, 5);
    expect(misura.altezza).toBeCloseTo(altezza, 5);
  });
});

describe('Logo', () => {
  it.each(Object.keys(variantiLogo) as VarianteLogo[])(
    'variante %s: disegno completo con un colore del tema',
    async (variante) => {
      await render(<Logo testID="logo" posto="benvenuto" variante={variante} />);
      const albero = JSON.stringify(screen.toJSON());
      // Tutti i 44 tracciati del disegno, nessun colore scritto a mano.
      expect(albero.match(/"d":"M/g)).toHaveLength(44);
      // React Native SVG converte il colore in numero: il gruppo che lo dichiara è quello con propList.
      const dichiarati = [
        ...albero.matchAll(/"fill":\{"type":0,"payload":(\d+)\},"propList":\["fill"\]/g),
      ];
      expect(dichiarati).toHaveLength(1);
      expect(Number(dichiarati[0]![1])).toBe(processColor(tema.colori[variantiLogo[variante]]));
    },
  );

  it('ha il nome per lo screen reader', async () => {
    await render(<Logo posto="intestazioneHome" />);
    expect(screen.getByLabelText('Galluccio Parrucchieri')).toBeTruthy();
    expect(screen.getByRole('image', { name: 'Galluccio Parrucchieri' })).toBeTruthy();
  });

  it('decorativo: lo screen reader lo salta', async () => {
    await render(<Logo posto="fondoHome" decorativo />);
    expect(screen.queryByLabelText('Galluccio Parrucchieri')).toBeNull();
  });

  it('non esce mai dal contenitore: si restringe intero, nelle sue proporzioni (prova 0.2.0, P4)', async () => {
    await render(<Logo posto="benvenuto" testID="logo" />);
    const { larghezza, altezza } = misuraLogo('benvenuto');
    expect(screen.getByTestId('logo')).toHaveStyle({
      width: larghezza,
      maxWidth: '100%',
      aspectRatio: larghezza / altezza,
    });
  });
});

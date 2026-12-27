// I barbieri in Home: tutti in vista, senza scorrere di lato (Matteo, 24/12/2026).
import { render, screen } from '@testing-library/react-native';

import {
  Barbieri,
  barbieriInHome,
  colonneGriglia,
  colonneTelefono,
  scegliBarbieri,
} from '@/components/home/barbieri';
import type { Barbiere } from '@/lib/salone';

jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useLarghezza: () => 'compatta',
  useFinestra: () => ({ larghezza: 390, scalaTesto: 1 }),
}));

const nomi = ['Luigi G.', 'Vincenzo V.', 'Vincenzo I.', 'Emanuele D.', 'Dario', 'Marco', 'Anna'];
const primi = (quanti: number, prefisso = 'b'): Barbiere[] =>
  nomi.slice(0, quanti).map((nome, i) => ({ id: `${prefisso}${i}`, nome, fotoPercorso: null }));

describe('Barbieri in Home', () => {
  it('sul telefono si vedono tutti e quattro, senza un elenco che scorre', async () => {
    await render(<Barbieri barbieri={primi(4)} />);
    for (const nome of nomi.slice(0, 4)) expect(screen.getByLabelText(nome)).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toContain('ScrollView');
  });

  it('fino a quattro li mostra tutti, nell’ordine del salone', () => {
    expect(scegliBarbieri([])).toEqual([]);
    expect(scegliBarbieri(primi(3))).toEqual(primi(3));
    expect(scegliBarbieri(primi(4))).toEqual(primi(4));
  });

  it('se sono di più ne sceglie quattro, sempre gli stessi finché l’app è aperta', () => {
    const tutti = primi(7);
    const scelti = scegliBarbieri(tutti);
    expect(scelti).toHaveLength(barbieriInHome);
    expect(scegliBarbieri(tutti.map((b) => ({ ...b })))).toEqual(scelti);
    expect(tutti.filter((b) => scelti.includes(b))).toEqual(scelti);
  });

  it('la scelta è a caso: prima o poi compaiono tutti', () => {
    const visti = new Set<string>();
    // Un prefisso diverso per giro vale come un'altra apertura dell'app.
    for (let giro = 0; giro < 200; giro++) {
      for (const b of scegliBarbieri(primi(7, `giro${giro}-`))) visti.add(b.nome);
    }
    expect(visti.size).toBe(7);
  });

  it('una riga sui telefoni, meno colonne con testo grande o un nome che si spezzerebbe', () => {
    for (const larghezza of [320, 360, 390, 430]) {
      expect(colonneTelefono(nomi.slice(0, 4), larghezza)).toBe(4);
    }
    expect(colonneTelefono(nomi, 390, { grande: true, scala: 2 })).toBe(2);
    expect(colonneTelefono(nomi, 390, { grande: true, scala: 3.1 })).toBe(1);
    expect(colonneTelefono(['Massimiliano R.'], 390)).toBe(2);
    // Sito ancora senza finestra (HTML statico): sempre una riga, o React trova due pagine diverse.
    expect(colonneTelefono(nomi, null, { grande: true, scala: 3.1 })).toBe(4);
  });

  it('su tablet e computer quattro foto, due se il testo grande spezzerebbe un nome (0.5.0-P4)', () => {
    for (const larghezza of [680, 720, 1100]) {
      expect(colonneGriglia(nomi, larghezza, 4)).toBe(4);
    }
    expect(colonneGriglia(nomi, 680, 4, 2)).toBe(2);
    expect(colonneGriglia(nomi, 1100, 4, 2)).toBe(4);
    expect(colonneGriglia(nomi, 680, 4, 3.1)).toBe(2);
    expect(colonneGriglia([], 680, 4, 3.1)).toBe(4);
  });
});

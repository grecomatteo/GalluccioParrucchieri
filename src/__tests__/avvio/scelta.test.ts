import { immaginiApertura } from '@/components/apertura/immagini';
import { datiLogo } from '@/components/logo/logo-dati';
import {
  attesaDatiMs,
  attesaMassimaMs,
  avanzamentoAvvio,
  puoUscire,
  sceltaApertura,
  type PassiAvvio,
} from '@/lib/avvio/scelta';

const tutti: PassiAvvio = { font: true, sessione: true, dati: true };

describe("scelta dell'apertura", () => {
  it("completa alla prima apertura dopo l'installazione (nessuna versione vista)", () => {
    expect(
      sceltaApertura({ riduciMovimento: false, versioneVista: null, versioneAttuale: '1.0.0' }),
    ).toBe('completa');
  });

  it('completa dopo un aggiornamento, media (con le forbici) in tutte le aperture successive', () => {
    expect(
      sceltaApertura({ riduciMovimento: false, versioneVista: '1.0.0', versioneAttuale: '1.1.0' }),
    ).toBe('completa');
    expect(
      sceltaApertura({ riduciMovimento: false, versioneVista: '1.1.0', versioneAttuale: '1.1.0' }),
    ).toBe('media');
  });

  it('con "riduci movimento" sempre ferma, anche alla prima apertura', () => {
    expect(
      sceltaApertura({ riduciMovimento: true, versioneVista: null, versioneAttuale: '1.0.0' }),
    ).toBe('ferma');
    expect(
      sceltaApertura({ riduciMovimento: true, versioneVista: '1.0.0', versioneAttuale: '1.0.0' }),
    ).toBe('ferma');
  });

  it('una versione vista strana (vuota, con spazi) non è quella attuale: completa', () => {
    for (const vista of ['', ' 1.0.0', '1.0.0 ', 'undefined']) {
      expect(
        sceltaApertura({ riduciMovimento: false, versioneVista: vista, versioneAttuale: '1.0.0' }),
      ).toBe('completa');
    }
  });
});

describe("avanzamento dell'avvio", () => {
  it('conta i passi fatti, da 0 a 1', () => {
    expect(avanzamentoAvvio({ font: false, sessione: false, dati: false })).toBe(0);
    expect(avanzamentoAvvio({ font: true, sessione: false, dati: false })).toBeCloseTo(1 / 3);
    expect(avanzamentoAvvio({ font: true, sessione: true, dati: false })).toBeCloseTo(2 / 3);
    expect(avanzamentoAvvio(tutti)).toBe(1);
  });
});

describe('quando il logo lascia il posto alla Home', () => {
  it("mai prima che l'animazione finisca, anche con tutto pronto", () => {
    expect(puoUscire({ animazioneFinita: false, passi: tutti, trascorsoMs: 99_999 })).toBe(false);
  });

  it('a fine animazione con tutto pronto esce subito', () => {
    expect(puoUscire({ animazioneFinita: true, passi: tutti, trascorsoMs: 0 })).toBe(true);
  });

  it("aspetta i dati della Home, ma al massimo un secondo dopo la fine dell'animazione", () => {
    const passi = { font: true, sessione: true, dati: false };
    expect(puoUscire({ animazioneFinita: true, passi, trascorsoMs: 0 })).toBe(false);
    expect(
      puoUscire({ animazioneFinita: true, passi, trascorsoMs: 0, dopoFineMs: attesaDatiMs - 1 }),
    ).toBe(false);
    // Poi la Home entra con gli skeleton.
    expect(
      puoUscire({ animazioneFinita: true, passi, trascorsoMs: 0, dopoFineMs: attesaDatiMs }),
    ).toBe(true);
    expect(puoUscire({ animazioneFinita: true, passi, trascorsoMs: attesaMassimaMs })).toBe(true);
  });

  it("senza font o sessione l'attesa dei dati scaduta non basta: conta il tempo massimo", () => {
    const passi = { font: true, sessione: false, dati: true };
    expect(
      puoUscire({ animazioneFinita: true, passi, trascorsoMs: 0, dopoFineMs: attesaDatiMs * 3 }),
    ).toBe(false);
  });

  it('senza font o sessione aspetta, ma non oltre il tempo massimo', () => {
    const passi = { font: true, sessione: false, dati: false };
    expect(puoUscire({ animazioneFinita: true, passi, trascorsoMs: attesaMassimaMs - 1 })).toBe(
      false,
    );
    expect(puoUscire({ animazioneFinita: true, passi, trascorsoMs: attesaMassimaMs })).toBe(true);
    expect(
      puoUscire({
        animazioneFinita: true,
        passi: { font: false, sessione: true, dati: true },
        trascorsoMs: attesaMassimaMs,
      }),
    ).toBe(true);
  });
});

describe("immagini dell'apertura", () => {
  it("ce n'è una per ogni tracciato dei gruppi 1–5 (se cambia il logo: npm run apertura)", () => {
    for (const gruppo of [
      'elementi-1',
      'elementi-2',
      'elementi-3',
      'elementi-4',
      'elementi-5',
    ] as const) {
      expect(immaginiApertura.gruppi[gruppo]).toHaveLength(datiLogo.gruppi[gruppo].length);
    }
    expect(immaginiApertura.sottotitolo).toBeDefined();
    expect(immaginiApertura.riflesso).toBeDefined();
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  attesaNuovoCodice,
  durataCodiceMinuti,
  minutiESecondi,
  secondiRimasti,
} from '@/lib/accesso/attesa';

describe('tempi del codice', () => {
  // I testi dell'app ("Vale 10 minuti", "Invia di nuovo tra 1:00") devono dire quello che fa il server.
  const config = readFileSync(join(__dirname, '../../../supabase/config.jsonc'), 'utf8');

  it('l’attesa tra due codici è quella del server (max_frequency)', () => {
    expect(config).toMatch(new RegExp(`"max_frequency":\\s*"${attesaNuovoCodice}s"`));
  });

  it('la durata del codice è quella del server (otp_expiry)', () => {
    expect(config).toMatch(new RegExp(`"otp_expiry":\\s*${durataCodiceMinuti * 60}\\b`));
  });
});

describe('secondiRimasti', () => {
  it('conta per eccesso: a 59,1 secondi mancano ancora 1 secondo', () => {
    expect(secondiRimasti(0, 0, 60)).toBe(60);
    expect(secondiRimasti(0, 59_100, 60)).toBe(1);
    expect(secondiRimasti(0, 60_000, 60)).toBe(0);
  });

  it('non va mai sotto zero, anche dopo ore in sfondo', () => {
    expect(secondiRimasti(0, 3 * 60 * 60 * 1000, 60)).toBe(0);
  });

  it("se l'orologio del telefono torna indietro non supera la durata", () => {
    // Ora cambiata a mano o sincronizzata: adesso è prima della partenza.
    expect(secondiRimasti(10_000, 0, 60)).toBe(60);
  });
});

describe('minutiESecondi', () => {
  it('scrive minuti e secondi con due cifre per i secondi', () => {
    expect(minutiESecondi(60)).toBe('1:00');
    expect(minutiESecondi(42)).toBe('0:42');
    expect(minutiESecondi(5)).toBe('0:05');
    expect(minutiESecondi(0)).toBe('0:00');
    expect(minutiESecondi(-3)).toBe('0:00');
  });
});

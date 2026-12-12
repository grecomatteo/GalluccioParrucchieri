import { clientFinto } from '@/aiuti-test/client-supabase-finto';
import {
  leggiOrePromemoria,
  oraBreve,
  testoGiornoPrima,
  titoloPrimaDellInizio,
} from '@/lib/notifiche/preferenze';

describe('ore dei promemoria', () => {
  it('legge l’ora di Postgres, anche con secondi e frazioni; rifiuta il resto', () => {
    expect(oraBreve('18:00:00')).toBe('18:00');
    expect(oraBreve('07:30')).toBe('07:30');
    expect(oraBreve('23:59:59.999')).toBe('23:59');
    expect(oraBreve('24:00:00')).toBeNull();
    expect(oraBreve('18:61:00')).toBeNull();
    expect(oraBreve('boh')).toBeNull();
    expect(oraBreve('')).toBeNull();
  });

  it('scrive i minuti come li direbbe una persona', () => {
    expect(titoloPrimaDellInizio(60)).toBe('Un’ora prima');
    expect(titoloPrimaDellInizio(120)).toBe('Due ore prima');
    expect(titoloPrimaDellInizio(30)).toBe('30 minuti prima');
    expect(titoloPrimaDellInizio(90)).toBe('1 ora e 30 minuti prima');
    expect(titoloPrimaDellInizio(150)).toBe('2 ore e 30 minuti prima');
    expect(titoloPrimaDellInizio(360)).toBe('6 ore prima');
    expect(titoloPrimaDellInizio(61)).toBe('1 ora e 1 minuto prima');
    expect(titoloPrimaDellInizio(1)).toBe('1 minuto prima');
    expect(testoGiornoPrima({ giornoPrima: '18:00', minutiPrima: 60 })).toBe(
      'Alle 18:00 del giorno prima',
    );
  });

  it('dal database: valori validi, oppure un errore (mai ore inventate)', async () => {
    const buono = clientFinto({
      impostazioni_salone: {
        data: { ora_promemoria_giorno_prima: '18:00:00', minuti_promemoria_prima: 60 },
        error: null,
      },
    });
    expect(await leggiOrePromemoria(buono.client)).toEqual({
      giornoPrima: '18:00',
      minutiPrima: 60,
    });
    for (const data of [
      null,
      { ora_promemoria_giorno_prima: 'boh', minuti_promemoria_prima: 60 },
      { ora_promemoria_giorno_prima: '18:00:00', minuti_promemoria_prima: 0 },
      { ora_promemoria_giorno_prima: '18:00:00', minuti_promemoria_prima: null },
    ]) {
      const { client } = clientFinto({ impostazioni_salone: { data, error: null } });
      await expect(leggiOrePromemoria(client)).rejects.toThrow();
    }
    const rete = clientFinto({ impostazioni_salone: { data: null, error: new Error('rete') } });
    await expect(leggiOrePromemoria(rete.client)).rejects.toThrow('rete');
  });
});

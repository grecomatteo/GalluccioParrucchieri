import { minutiDaOra, senzaOrari, settimanaOrari } from '@/lib/salone';

describe('orario del salone', () => {
  it('raggruppa le fasce per giorno, dal lunedì, in ordine di inizio', () => {
    const settimana = settimanaOrari(
      [
        { giorno_settimana: 2, inizio: '15:00:00', fine: '19:30:00' },
        { giorno_settimana: 2, inizio: '09:00:00', fine: '13:00:00' },
        { giorno_settimana: 6, inizio: '08:30:00', fine: '13:00:00' },
      ],
      2,
    );
    expect(settimana).toHaveLength(7);
    expect(settimana[0]).toMatchObject({ nome: 'Lunedì', sigla: 'Lun', fasce: [], oggi: false });
    expect(settimana[1]).toMatchObject({
      sigla: 'Mar',
      fasce: ['9:00 – 13:00', '15:00 – 19:30'],
      oggi: true,
    });
    expect(settimana[5]?.fasce).toEqual(['8:30 – 13:00']);
    expect(settimana[6]).toMatchObject({ nome: 'Domenica', fasce: [] });
  });

  it('scarta righe con giorni o orari non validi', () => {
    const settimana = settimanaOrari(
      [
        { giorno_settimana: 0, inizio: '09:00', fine: '10:00' },
        { giorno_settimana: 8, inizio: '09:00', fine: '10:00' },
        { giorno_settimana: 3, inizio: 'nove', fine: '10:00' },
        { giorno_settimana: 3, inizio: '12:00', fine: '11:00' },
        { giorno_settimana: 3, inizio: '25:00', fine: '26:00' },
      ],
      1,
    );
    expect(senzaOrari(settimana)).toBe(true);
  });

  it('accetta la fine alle 24:00 e i secondi con decimali', () => {
    expect(minutiDaOra('24:00:00')).toBe(1440);
    expect(minutiDaOra('24:01')).toBeNull();
    expect(minutiDaOra('09:15:00.000')).toBe(555);
    expect(
      settimanaOrari([{ giorno_settimana: 5, inizio: '20:00', fine: '24:00' }], 5)[4]?.fasce,
    ).toEqual(['20:00 – 24:00']);
  });

  it('senza righe dice che non ci sono orari', () => {
    expect(senzaOrari(settimanaOrari([], 3))).toBe(true);
  });
});

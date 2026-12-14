import { daJsonAnnullati, leggiAnnullati, testoMotivo } from '@/lib/gestionale';

const riga = (campi: Record<string, unknown> = {}) => ({
  id: 'x1',
  barbiere_id: 'b1',
  barbiere: 'Luigi',
  servizio_id: 's1',
  servizio: 'Taglio',
  inizio: '2026-12-10T08:30:00+00:00',
  fine: '2026-12-10T09:00:00+00:00',
  cliente: 'Luca B.',
  tipo_cliente: 'app',
  motivo: 'disdetta_cliente',
  annullato_il: '2026-12-09T18:00:00+00:00',
  ...campi,
});

const risposta = (annullati: unknown[]) => ({
  dal: '2026-12-10',
  giorni: 1,
  fuso_orario: 'Europe/Rome',
  annullati,
});

describe('annullati del salone', () => {
  it('legge le righe con l ora nel fuso del salone, in ordine', () => {
    const a = daJsonAnnullati(
      risposta([riga({ id: 'x2', inizio: '2026-12-10T15:00:00Z' }), riga()]),
    );
    expect(a.annullati.map((x) => [x.id, x.ora, x.motivo])).toEqual([
      ['x1', '9:30', 'disdetta_cliente'],
      ['x2', '16:00', 'disdetta_cliente'],
    ]);
    expect(testoMotivo.disdetta_cliente).toBe('Disdetto dal cliente');
  });

  it('motivo nuovo o assente: null; anonimo senza nome; tipo sconosciuto: anonimo', () => {
    const [x] = daJsonAnnullati(
      risposta([riga({ motivo: 'motivo_futuro', cliente: null, tipo_cliente: 'altro' })]),
    ).annullati;
    expect(x).toMatchObject({ motivo: null, cliente: null, tipoCliente: 'anonimo' });
  });

  it('una riga rovinata si scarta; se nessuna si legge è un guasto', () => {
    expect(daJsonAnnullati(risposta([riga(), riga({ inizio: 'ieri' })])).annullati).toHaveLength(1);
    expect(() => daJsonAnnullati(risposta([riga({ id: null })]))).toThrow();
    expect(() => daJsonAnnullati({ dal: '2026-12-10', annullati: [] })).toThrow();
    expect(daJsonAnnullati(risposta([])).annullati).toEqual([]);
  });

  it('una data sbagliata non arriva al server', async () => {
    const rpc = jest.fn();
    await expect(
      leggiAnnullati({ rpc } as unknown as Parameters<typeof leggiAnnullati>[0], '2026-02-31'),
    ).rejects.toMatchObject({ message: 'Richiesta non valida' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('chiede un giorno solo e passa l errore del server', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: null, error: { code: '42501' } });
    await expect(
      leggiAnnullati({ rpc } as unknown as Parameters<typeof leggiAnnullati>[0], '2026-12-10'),
    ).rejects.toMatchObject({ code: '42501' });
    expect(rpc).toHaveBeenCalledWith('annullati_salone', { dal: '2026-12-10', giorni: 1 });
  });
});

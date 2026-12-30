import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { testiConsensi } from '@/lib/consensi/testi';
import { consegnaFile, svuotaScarichi } from '@/lib/profilo/consegna';
import { attesaRevoca, consegnaFile as consegnaSito } from '@/lib/profilo/consegna.web';
import { nomeFileDati, scaricaMieiDati } from '@/lib/profilo/scarica';
import type { ClientSupabase } from '@/lib/supabase';

// File e cartella finti in memoria: ricordano cosa è stato scritto e cosa esiste ancora.
const mockDisco = { cartella: false, file: new Map<string, string>() };
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: jest.fn().mockImplementation(() => ({
    get exists() {
      return mockDisco.cartella;
    },
    create: () => {
      mockDisco.cartella = true;
    },
    delete: () => {
      mockDisco.cartella = false;
      mockDisco.file.clear();
    },
  })),
  File: jest.fn().mockImplementation((_cartella: unknown, nome: string) => ({
    uri: `file:///cache/scarico-dati/${nome}`,
    create: () => {
      if (!mockDisco.cartella) throw new Error('cartella assente');
      mockDisco.file.set(nome, '');
    },
    write: async (testo: string) => {
      mockDisco.file.set(nome, testo);
    },
  })),
}));
let mockPiattaforma = 'ios';
jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockPiattaforma;
    },
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

const datiEsportati = { versione: 1, account: { email: 'marco@example.com' }, appuntamenti: [] };

function clientCon(rpc: () => Promise<{ data: unknown; error: unknown }>) {
  return { rpc: jest.fn(rpc) } as unknown as ClientSupabase & { rpc: jest.Mock };
}

beforeEach(() => {
  mockDisco.cartella = false;
  mockDisco.file.clear();
  mockPiattaforma = 'ios';
  jest.clearAllMocks();
});

describe('nomeFileDati', () => {
  it('mette la data del giorno nel nome', () => {
    expect(nomeFileDati(new Date(2026, 0, 5, 23, 59))).toBe('galluccio-miei-dati-2026-01-05.json');
  });
});

describe('scaricaMieiDati', () => {
  it('chiede i dati al database e consegna il file JSON', async () => {
    const consegna = jest.fn(async () => undefined);
    const client = clientCon(async () => ({ data: datiEsportati, error: null }));
    const esito = await scaricaMieiDati(client, consegna, new Date(2026, 11, 10));
    expect(esito).toEqual({ ok: true });
    expect(client.rpc).toHaveBeenCalledWith('esporta_miei_dati');
    expect(consegna).toHaveBeenCalledWith(
      'galluccio-miei-dati-2026-12-10.json',
      expect.stringContaining('\n  "'),
    );
  });

  it('nel file ci sono anche le parole dei consensi e dove leggere l’informativa', async () => {
    const consegna = jest.fn<Promise<void>, [string, string]>(async () => undefined);
    await scaricaMieiDati(
      clientCon(async () => ({ data: datiEsportati, error: null })),
      consegna,
    );
    const { testi_dei_consensi, informativa, ...resto } = JSON.parse(consegna.mock.calls[0]![1]);
    expect(resto).toEqual(datiEsportati);
    expect(testi_dei_consensi).toEqual(testiConsensi);
    expect(informativa).toContain('Informativa privacy');
  });

  it('un rifiuto del database diventa una frase, senza consegnare nulla', async () => {
    const consegna = jest.fn(async () => undefined);
    const client = clientCon(async () => ({
      data: null,
      error: { message: 'permission denied for function esporta_miei_dati', code: '42501' },
    }));
    const esito = await scaricaMieiDati(client, consegna);
    expect(esito.ok).toBe(false);
    if (!esito.ok) expect(esito.messaggio).not.toMatch(/permission|42501|esporta/);
    expect(consegna).not.toHaveBeenCalled();
  });

  it('senza rete lo dice, senza consegnare nulla', async () => {
    const consegna = jest.fn(async () => undefined);
    const client = clientCon(async () => {
      throw new TypeError('Network request failed');
    });
    const esito = await scaricaMieiDati(client, consegna);
    expect(esito.ok).toBe(false);
    expect(consegna).not.toHaveBeenCalled();
  });

  it('una risposta vuota non diventa un file vuoto', async () => {
    const consegna = jest.fn(async () => undefined);
    const esito = await scaricaMieiDati(
      clientCon(async () => ({ data: null, error: null })),
      consegna,
    );
    expect(esito.ok).toBe(false);
    expect(consegna).not.toHaveBeenCalled();
  });

  it('se la consegna non riesce lo dice senza mostrare dati né percorsi', async () => {
    const consegna = jest.fn(async () => {
      throw new Error('ENOSPC file:///cache/galluccio-miei-dati.json marco@example.com');
    });
    const esito = await scaricaMieiDati(
      clientCon(async () => ({ data: datiEsportati, error: null })),
      consegna,
    );
    expect(esito).toEqual({
      ok: false,
      messaggio: 'Non riusciamo a preparare il file. Riprova tra poco.',
    });
  });

  it('non scrive mai il contenuto nei log', async () => {
    const spie = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      jest.spyOn(console, m).mockImplementation(() => undefined),
    );
    await scaricaMieiDati(
      clientCon(async () => ({ data: datiEsportati, error: null })),
      jest.fn(async () => {
        throw new Error('rotto');
      }),
    );
    await scaricaMieiDati(clientCon(async () => ({ data: datiEsportati, error: null })));
    for (const spia of spie) {
      expect(spia).not.toHaveBeenCalled();
      spia.mockRestore();
    }
  });
});

describe('consegna sul telefono', () => {
  it('su iPhone scrive il file, apre la condivisione e lo cancella subito dopo', async () => {
    let scrittoAlMomento = '';
    (Sharing.shareAsync as jest.Mock).mockImplementationOnce(async () => {
      scrittoAlMomento = mockDisco.file.get('dati.json') ?? '';
    });
    await consegnaFile('dati.json', '{"a":1}');
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/scarico-dati/dati.json', {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: 'I tuoi dati',
    });
    expect(scrittoAlMomento).toBe('{"a":1}');
    expect(mockDisco.cartella).toBe(false);
    expect(mockDisco.file.size).toBe(0);
  });

  it('su Android il file resta finché l’altra app non l’ha letto', async () => {
    mockPiattaforma = 'android';
    await consegnaFile('dati.json', '{"a":1}');
    expect(mockDisco.file.get('dati.json')).toBe('{"a":1}');
  });

  it('su Android il file della volta prima si toglie al nuovo scarico e all’apertura', async () => {
    mockPiattaforma = 'android';
    await consegnaFile('vecchio.json', '{}');
    await consegnaFile('nuovo.json', '{}');
    expect([...mockDisco.file.keys()]).toEqual(['nuovo.json']);
    svuotaScarichi();
    expect(mockDisco.file.size).toBe(0);
  });

  it('cancella il file anche se la condivisione non riesce, anche su Android', async () => {
    mockPiattaforma = 'android';
    (Sharing.shareAsync as jest.Mock).mockRejectedValueOnce(new Error('annullata'));
    await expect(consegnaFile('dati.json', '{}')).rejects.toThrow();
    expect(mockDisco.file.size).toBe(0);
  });

  it('senza condivisione sul dispositivo non scrive nessun file', async () => {
    (Sharing.isAvailableAsync as jest.Mock).mockResolvedValueOnce(false);
    await expect(consegnaFile('dati.json', '{}')).rejects.toThrow();
    expect(File).not.toHaveBeenCalled();
  });

  it('svuotare senza nulla da togliere non dà errori', () => {
    expect(() => svuotaScarichi()).not.toThrow();
  });
});

describe('consegna sul sito', () => {
  const originali = { URL: global.URL, document: (global as { document?: unknown }).document };
  let collegamento: {
    href: string;
    download: string;
    rel: string;
    click: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    collegamento = { href: '', download: '', rel: '', click: jest.fn(), remove: jest.fn() };
    Object.assign(global, {
      URL: Object.assign(function () {}, {
        createObjectURL: jest.fn(() => 'blob:indirizzo'),
        revokeObjectURL: jest.fn(),
      }),
      document: {
        createElement: jest.fn(() => collegamento),
        body: { appendChild: jest.fn() },
      },
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    Object.assign(global, originali);
  });

  it('scarica il file con il suo nome e poi revoca l’indirizzo del Blob', async () => {
    await consegnaSito('dati.json', '{"a":1}');
    expect(collegamento.download).toBe('dati.json');
    expect(collegamento.href).toBe('blob:indirizzo');
    expect(collegamento.click).toHaveBeenCalled();
    expect(collegamento.remove).toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    jest.advanceTimersByTime(attesaRevoca);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:indirizzo');
  });

  it('revoca l’indirizzo anche se il download non parte', async () => {
    collegamento.click.mockImplementation(() => {
      throw new Error('bloccato');
    });
    await expect(consegnaSito('dati.json', '{}')).rejects.toThrow();
    jest.advanceTimersByTime(attesaRevoca);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:indirizzo');
  });
});

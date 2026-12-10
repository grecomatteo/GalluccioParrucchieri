import {
  creaArchivioCifrato,
  daUtf8,
  inUtf8,
  nomeChiaveSessione,
  prefissoCifrato,
  type Cassaforte,
  type Cifratore,
  type Deposito,
} from '@/lib/archivio-cifrato';

// Finti equivalenti: un deposito in memoria, un portachiavi in memoria e un "cifratore" che lega
// il testo alla chiave e al nome (decifrare con un'altra chiave o un altro nome fallisce), come
// fa AES-GCM con il dato autenticato.
function deposito(): Deposito & { dati: Map<string, string> } {
  const dati = new Map<string, string>();
  return {
    dati,
    getItem: (nome) => dati.get(nome) ?? null,
    setItem: (nome, valore) => void dati.set(nome, valore),
    removeItem: (nome) => void dati.delete(nome),
  };
}

function cassaforte(iniziale?: string): Cassaforte & { scritture: number } {
  let valore = iniziale ?? null;
  const c = {
    scritture: 0,
    leggi: jest.fn(async () => valore),
    scrivi: jest.fn(async (_nome: string, nuovo: string) => {
      c.scritture++;
      valore = nuovo;
    }),
  };
  return c;
}

let chiaviCreate = 0;
const cifratore: Cifratore = {
  nuovaChiave: async () => `chiave-${++chiaviCreate}`,
  cifra: async (testo, chiave, nome) => JSON.stringify({ chiave, nome, testo }),
  decifra: async (cifrato, chiave, nome) => {
    const dato = JSON.parse(cifrato) as { chiave: string; nome: string; testo: string };
    if (dato.chiave !== chiave || dato.nome !== nome) throw new Error('Autenticazione fallita');
    return dato.testo;
  },
};

const sessione = '{"access_token":"a","refresh_token":"r","user":{"email":"anna@esempio.it"}}';

describe('archivio cifrato della sessione', () => {
  it('salva solo il valore cifrato e lo rilegge in chiaro', async () => {
    const d = deposito();
    const archivio = creaArchivioCifrato({ cassaforte: cassaforte(), deposito: d, cifratore });
    await archivio.setItem('sb-auth-token', sessione);
    const salvato = d.dati.get('sb-auth-token')!;
    expect(salvato.startsWith(prefissoCifrato)).toBe(true);
    expect(await archivio.getItem('sb-auth-token')).toBe(sessione);
  });

  it('crea la chiave una volta sola, anche con scritture in parallelo', async () => {
    const c = cassaforte();
    const archivio = creaArchivioCifrato({ cassaforte: c, deposito: deposito(), cifratore });
    await Promise.all([
      archivio.setItem('sb-auth-token', sessione),
      archivio.setItem('sb-auth-token-code-verifier', 'verificatore'),
    ]);
    expect(c.scritture).toBe(1);
    expect(c.scrivi).toHaveBeenCalledWith(nomeChiaveSessione, expect.any(String));
    expect(await archivio.getItem('sb-auth-token-code-verifier')).toBe('verificatore');
  });

  it('dopo un ripristino su un altro telefono (chiave diversa) cancella il valore: non collegati', async () => {
    const d = deposito();
    const vecchio = creaArchivioCifrato({ cassaforte: cassaforte(), deposito: d, cifratore });
    await vecchio.setItem('sb-auth-token', sessione);
    // Stesso deposito (arrivato col backup), portachiavi vuoto: nasce una chiave nuova.
    const nuovo = creaArchivioCifrato({ cassaforte: cassaforte(), deposito: d, cifratore });
    expect(await nuovo.getItem('sb-auth-token')).toBeNull();
    expect(d.dati.has('sb-auth-token')).toBe(false);
  });

  it('non usa un valore in chiaro (formato vecchio o scritto da altri)', async () => {
    const d = deposito();
    d.setItem('sb-auth-token', sessione);
    const archivio = creaArchivioCifrato({ cassaforte: cassaforte(), deposito: d, cifratore });
    expect(await archivio.getItem('sb-auth-token')).toBeNull();
    expect(d.dati.has('sb-auth-token')).toBe(false);
  });

  it('non accetta un valore spostato sotto un altro nome', async () => {
    const d = deposito();
    const archivio = creaArchivioCifrato({ cassaforte: cassaforte(), deposito: d, cifratore });
    await archivio.setItem('a', sessione);
    d.setItem('b', d.dati.get('a')!);
    expect(await archivio.getItem('b')).toBeNull();
  });

  it('con il portachiavi momentaneamente illeggibile non cancella la sessione e riprova dopo', async () => {
    const d = deposito();
    const c = cassaforte();
    const archivio = creaArchivioCifrato({ cassaforte: c, deposito: d, cifratore });
    await archivio.setItem('sb-auth-token', sessione);

    const bloccato = creaArchivioCifrato({
      cassaforte: {
        ...c,
        leggi: jest.fn().mockRejectedValueOnce(new Error('bloccato')).mockImplementation(c.leggi),
      },
      deposito: d,
      cifratore,
    });
    expect(await bloccato.getItem('sb-auth-token')).toBeNull();
    expect(d.dati.has('sb-auth-token')).toBe(true);
    // Al tentativo dopo il portachiavi risponde: la sessione c'è ancora.
    expect(await bloccato.getItem('sb-auth-token')).toBe(sessione);
  });

  it('restituisce null per un valore che non esiste e cancella quando richiesto', async () => {
    const d = deposito();
    const archivio = creaArchivioCifrato({ cassaforte: cassaforte(), deposito: d, cifratore });
    expect(await archivio.getItem('niente')).toBeNull();
    await archivio.setItem('x', 'y');
    await archivio.removeItem('x');
    expect(await archivio.getItem('x')).toBeNull();
  });
});

describe('UTF-8', () => {
  it.each(['', 'ascii', 'Niccolò àèìòù', '日本語', 'emoji 💈✂️', '{"a":"\\u0000"}'])(
    'andata e ritorno di %j',
    (testo) => {
      expect(daUtf8(inUtf8(testo))).toBe(testo);
    },
  );

  it('codifica come TextEncoder', () => {
    const testo = 'Galluccio ✂️ già';
    expect(Array.from(inUtf8(testo))).toEqual(Array.from(new TextEncoder().encode(testo)));
  });

  it('rifiuta byte che non sono UTF-8', () => {
    expect(() => daUtf8(Uint8Array.from([0xff, 0xfe]))).toThrow();
  });
});

describe('archivio cifrato, casi rari', () => {
  it('non cancella un valore nuovo scritto mentre si decifrava quello vecchio', async () => {
    const d = deposito();
    d.setItem('sb-auth-token-code-verifier', 'in chiaro, da scartare');
    let scriviNelFrattempo: () => void = () => {};
    const c = cassaforte('chiave-x');
    const archivio = creaArchivioCifrato({
      cassaforte: {
        ...c,
        leggi: async (nome) => {
          scriviNelFrattempo();
          return c.leggi(nome);
        },
      },
      deposito: d,
      cifratore,
    });
    scriviNelFrattempo = () => d.setItem('sb-auth-token-code-verifier', 'c1:nuovo');
    expect(await archivio.getItem('sb-auth-token-code-verifier')).toBeNull();
    expect(d.dati.get('sb-auth-token-code-verifier')).toBe('c1:nuovo');
  });

  it('con una chiave rovinata nel portachiavi ne crea una nuova e salva', async () => {
    const d = deposito();
    const c = cassaforte('rovinata');
    const archivio = creaArchivioCifrato({
      cassaforte: c,
      deposito: d,
      cifratore: {
        ...cifratore,
        cifra: async (testo, chiave, nome) => {
          if (chiave === 'rovinata') throw new Error('Chiave non valida');
          return cifratore.cifra(testo, chiave, nome);
        },
      },
    });
    await archivio.setItem('sb-auth-token', sessione);
    expect(c.scritture).toBe(1);
    expect(await archivio.getItem('sb-auth-token')).toBe(sessione);
  });

  it('con il portachiavi che non risponde il salvataggio fallisce senza scrivere niente', async () => {
    const d = deposito();
    const archivio = creaArchivioCifrato({
      cassaforte: {
        leggi: async () => Promise.reject(new Error('bloccato')),
        scrivi: async () => {},
      },
      deposito: d,
      cifratore,
    });
    await expect(archivio.setItem('sb-auth-token', sessione)).rejects.toThrow('bloccato');
    expect(d.dati.size).toBe(0);
  });
});

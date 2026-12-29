import { router } from 'expo-router';
import { Platform } from 'react-native';

import {
  chiaveRitorno,
  consumaRitorno,
  dimenticaRitorno,
  percorsoDopoAccesso,
  ricordaRitorno,
  ritornoAppuntamento,
  ritornoAvviso,
  ritornoPrenota,
  vaiDopoAccesso,
} from '@/lib/ritorno';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), navigate: jest.fn(), dismissAll: jest.fn(), canDismiss: jest.fn() },
}));
const replace = jest.mocked(router.replace);

// La spiegazione delle notifiche già vista, salvo nei test che dicono il contrario.
const mockSpiegazioneVista = jest.fn(() => true);
jest.mock('@/lib/notifiche/memoria', () => ({
  memoriaNotifiche: { spiegazioneVista: () => mockSpiegazioneVista() },
}));

const piattaformaOriginale = Platform.OS;

// I test girano fuori dal browser: un sessionStorage finto, con gli stessi metodi.
class SalvataggioFinto {
  private voci = new Map<string, string>();
  get length() {
    return this.voci.size;
  }
  key(indice: number) {
    return [...this.voci.keys()][indice] ?? null;
  }
  getItem(nome: string) {
    return this.voci.get(nome) ?? null;
  }
  setItem(nome: string, valore: string) {
    this.voci.set(nome, String(valore));
  }
  removeItem(nome: string) {
    this.voci.delete(nome);
  }
  clear() {
    this.voci.clear();
  }
}
const salvataggio = new SalvataggioFinto();
Object.defineProperty(window, 'sessionStorage', { value: salvataggio, configurable: true });

function usaSito() {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
}

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { value: piattaformaOriginale, configurable: true });
  dimenticaRitorno();
  salvataggio.clear();
  jest.clearAllMocks();
});

describe('chiave di ritorno', () => {
  it.each(['prenota', 'carta', 'profilo'] as const)('accetta %s', (chiave) => {
    expect(chiaveRitorno(chiave)).toBe(chiave);
  });

  it.each([
    ['vuota', ''],
    ['sconosciuta', 'gestionale'],
    ['percorso interno', '/profilo'],
    ['percorso esterno', 'https://esempio.it'],
    ['indirizzo senza schema', '//esempio.it'],
    ['maiuscole', 'PROFILO'],
    ['con spazi', ' profilo '],
    ['ereditata da Object', 'toString'],
    ['numero', 3],
    ['nulla', null],
    ['assente', undefined],
  ])('rifiuta una chiave %s', (_caso, valore) => {
    expect(chiaveRitorno(valore)).toBeNull();
  });
});

describe('percorso dopo l’accesso', () => {
  it('porta alla scheda della chiave', () => {
    expect(percorsoDopoAccesso('prenota')).toBe('/prenota');
    expect(percorsoDopoAccesso('carta')).toBe('/carta');
    expect(percorsoDopoAccesso('profilo')).toBe('/profilo');
  });

  it('senza chiave porta alla Home', () => {
    expect(percorsoDopoAccesso(null)).toBe('/');
  });

  const andrea = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  it('con "Prenota con Andrea" il barbiere resta scelto dopo l’accesso', () => {
    ricordaRitorno(ritornoPrenota(andrea));
    expect(percorsoDopoAccesso(consumaRitorno())).toEqual({
      pathname: '/prenota',
      params: { barbiere: andrea },
    });
    expect(ritornoPrenota(null)).toBe('prenota');
  });

  it('dal pulsante di un’email si torna proprio a quell’appuntamento, da un avviso a quell’avviso', () => {
    ricordaRitorno(ritornoAppuntamento(andrea));
    expect(percorsoDopoAccesso(consumaRitorno())).toEqual({
      pathname: '/appuntamenti/[id]',
      params: { id: andrea },
    });
    ricordaRitorno(ritornoAvviso(andrea));
    expect(percorsoDopoAccesso(consumaRitorno())).toEqual({
      pathname: '/i-tuoi-avvisi/[id]',
      params: { id: andrea },
    });
    // Un indirizzo rovinato porta all'elenco.
    expect(percorsoDopoAccesso(ritornoAppuntamento(null))).toBe('/appuntamenti');
    expect(percorsoDopoAccesso(ritornoAvviso(null))).toBe('/i-tuoi-avvisi');
  });

  it.each([
    'prenota:',
    'prenota:chiunque',
    'prenota://cattivo.example',
    `carta:${andrea}`,
    'appuntamento:',
    'appuntamento',
    'appuntamento:../profilo',
    'appuntamento:https://cattivo.example',
    `appuntamento:${andrea}/altro`,
    `appuntamento:${andrea}:${andrea}`,
    `appuntamenti:${andrea}`,
    'avviso:1',
    `toString:${andrea}`,
    `:${andrea}`,
  ])('rifiuta un id che non è un uuid, o una chiave che non lo porta: %s', (valore) => {
    expect(chiaveRitorno(valore)).toBeNull();
  });
});

describe('sul telefono (in memoria)', () => {
  it('ricorda la chiave e la usa una volta sola', () => {
    ricordaRitorno('carta');

    expect(consumaRitorno()).toBe('carta');
    expect(consumaRitorno()).toBeNull();
  });

  it("l'ultima chiave vince", () => {
    ricordaRitorno('carta');
    ricordaRitorno('profilo');

    expect(consumaRitorno()).toBe('profilo');
  });

  it('non salva nulla sul salvataggio del sito', () => {
    ricordaRitorno('carta');

    expect(salvataggio.length).toBe(0);
  });
});

describe('sul sito (sessionStorage)', () => {
  beforeEach(usaSito);

  it('sopravvive alla ricarica della pagina', () => {
    ricordaRitorno('prenota');
    // La ricarica svuota la memoria del modulo ma non sessionStorage.
    expect(salvataggio.length).toBe(1);

    expect(consumaRitorno()).toBe('prenota');
    expect(salvataggio.length).toBe(0);
  });

  it('ignora un valore manomesso nel salvataggio', () => {
    ricordaRitorno('prenota');
    const nome = salvataggio.key(0) ?? '';
    salvataggio.setItem(nome, '//sito-cattivo.example');

    expect(consumaRitorno()).toBeNull();
    expect(salvataggio.length).toBe(0);
  });

  it('se sessionStorage non funziona si va alla Home, senza errori', () => {
    const setItem = jest.spyOn(salvataggio, 'setItem').mockImplementation(() => {
      throw new Error('bloccato');
    });
    const getItem = jest.spyOn(salvataggio, 'getItem').mockImplementation(() => {
      throw new Error('bloccato');
    });

    expect(() => ricordaRitorno('carta')).not.toThrow();
    expect(consumaRitorno()).toBeNull();

    setItem.mockRestore();
    getItem.mockRestore();
  });
});

describe('vaiDopoAccesso', () => {
  it('chiude le schermate dell’accesso e va alla scheda ricordata', () => {
    jest.mocked(router.canDismiss).mockReturnValue(true);
    ricordaRitorno('profilo');

    vaiDopoAccesso();

    expect(router.dismissAll).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/profilo');
  });

  it('se non c’è nulla da chiudere sostituisce la schermata', () => {
    jest.mocked(router.canDismiss).mockReturnValue(false);
    ricordaRitorno('profilo');

    vaiDopoAccesso();

    expect(router.dismissAll).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/profilo');
  });

  it('lo staff va dove gli si dice, e la scheda del cliente si dimentica', () => {
    ricordaRitorno('profilo');

    vaiDopoAccesso('/agenda');

    expect(replace).toHaveBeenCalledWith('/agenda');
    expect(consumaRitorno()).toBeNull();
  });

  it('senza chiave va alla Home', () => {
    vaiDopoAccesso();

    expect(replace).toHaveBeenCalledWith('/');
  });

  it('la prima volta passa dalla spiegazione delle notifiche, che poi torna alla scheda', () => {
    jest.mocked(router.canDismiss).mockReturnValue(true);
    mockSpiegazioneVista.mockReturnValueOnce(false);
    ricordaRitorno('prenota');

    vaiDopoAccesso();

    expect(router.dismissAll).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/notifiche');
    // La chiave resta per l'uscita dalla spiegazione.
    expect(consumaRitorno()).toBe('prenota');
  });
});

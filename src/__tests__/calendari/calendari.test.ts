// Calendari collegati: lettura, indirizzo, cosa aprire su ogni dispositivo, testi.
import {
  comeAggiungere,
  daJsonCalendari,
  daJsonNuovo,
  erroreNomeCalendario,
  indirizzoCalendario,
  nomeLibero,
  erroreCalendario,
} from '@/lib/gestionale/calendari';

const riga = {
  id: 'k1',
  nome: 'iPhone',
  tutto: false,
  mostra_nome: false,
  creato_il: '2026-12-26',
};
const gettone = 'aB3_-'.repeat(9);
const url = 'https://api.esempio.it/rest/v1/rpc/calendario?g=abc';

it('legge l’elenco; una riga illeggibile è un guasto, non un calendario taciuto', () => {
  const letti = daJsonCalendari({ calendari: [riga], puo_tutto: true, puo_suoi: true, massimo: 5 });
  expect(letti.calendari[0]).toMatchObject({ id: 'k1', mostraNome: false });
  expect(() => daJsonCalendari({ calendari: [riga, { nome: 'x' }] })).toThrow(/illeggibile/);
  expect(() => daJsonCalendari(null)).toThrow(/illeggibile/);
});

it('l’indirizzo si compone senza barre doppie', () => {
  expect(indirizzoCalendario('https://api.esempio.it//', 'abc')).toBe(url);
  expect(daJsonNuovo({ calendario: riga, gettone }, 'https://a.it').indirizzo).toContain(gettone);
});

it.each(['', 'corto', `${gettone}&x=1`, `${gettone}\n`, 7])(
  'un gettone strano si rifiuta e non finisce nell’errore (%j)',
  (strano) => {
    let messaggio = '';
    try {
      daJsonNuovo({ calendario: riga, gettone: strano }, 'https://a.it');
    } catch (e) {
      messaggio = String(e);
    }
    expect(messaggio).toBe('Error: Calendario: risposta illeggibile');
  },
);

it('apre il calendario giusto solo dove si può', () => {
  const apre = (...p: Parameters<typeof comeAggiungere>) => comeAggiungere(...p).apri?.url ?? null;
  const conWebcal = 'webcal://api.esempio.it/rest/v1/rpc/calendario?g=abc';
  expect(apre('apple', 'ios', url)).toBe(conWebcal);
  expect(apre('apple', 'web', url)).toBe(conWebcal);
  expect(apre('apple', 'android', url)).toBeNull();
  expect(apre('google', 'web', url)).toBe(
    `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(conWebcal)}`,
  );
  expect(apre('google', 'web-telefono', url)).toBeNull();
  expect(apre('apple', 'web-telefono', url)).toBe(conWebcal);
  expect(apre('google', 'ios', url)).toBeNull();
  expect(apre('google', 'android', url)).toBeNull();
  expect(apre('outlook', 'web', url)).toBeNull();
  expect(comeAggiungere('google', 'android', url).spiegazione).toMatch(/computer/);
});

it('il nome: proposto libero, mai vuoto, al massimo 30 caratteri', () => {
  const c = (nome: string) => ({ id: nome, nome, tutto: false, mostraNome: false, creatoIl: '' });
  expect(nomeLibero('iPhone', [])).toBe('iPhone');
  expect(nomeLibero('iPhone', [c('iphone '), c('iPhone 2')])).toBe('iPhone 3');
  expect(nomeLibero('', [c('')])).toBe('');
  expect(erroreNomeCalendario('  ')).toMatch(/Scrivi un nome/);
  expect(erroreNomeCalendario('💈'.repeat(30))).toBeNull();
  expect(erroreNomeCalendario('a'.repeat(31))).toMatch(/30/);
});

it('gli errori: un esito incerto si riconosce e ha parole sue per ogni azione', () => {
  const rete = { message: 'Network request failed' };
  const collega = erroreCalendario(rete, 'collega');
  expect(collega).toMatchObject({ incerto: true, testo: expect.stringMatching(/Guarda l’elenco/) });
  expect(erroreCalendario({ code: '57014' }, 'collega').incerto).toBe(true);
  const rigenera = erroreCalendario(rete, 'rigenera');
  expect(rigenera.testo).toMatch(/può aver già smesso/);
  expect(rigenera.testo).not.toMatch(/elenco/);
  expect(erroreCalendario(rete, 'scollega')).toMatchObject({ incerto: false });
  expect(erroreCalendario({ code: 'senza_rete' }, 'collega').testo).toMatch(/^Senza rete/);
  const troppi = erroreCalendario({ code: 'P0001', hint: 'troppi_calendari' }, 'collega');
  expect(troppi).toMatchObject({ incerto: false, testo: expect.stringMatching(/cinque/) });
});

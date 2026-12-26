import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { clientFinto, type Richiesta } from '@/aiuti-test/client-supabase-finto';
import ContattiSalone from '@/app/(gestionale)/salone/contatti';
import RegolePrenotazioni from '@/app/(gestionale)/salone/regole';
import { creaClientDati } from '@/lib/dati/client';
import {
  azzeraStatoRete,
  cambiDaScrivere,
  campoDelVincolo,
  salvaImpostazioni,
  segnaEsitoLettura,
} from '@/lib/gestionale';
import { vociSalone } from '@/lib/navigazione/voci-salone';
import { useRuolo, type StatoRuolo } from '@/lib/ruolo';
import { supabase } from '@/lib/supabase';

const mockNavigazione = { isFocused: jest.fn(() => true) };
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  Redirect: ({ href }: { href: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`deviato a ${href}`}</Text>;
  },
  useNavigation: () => mockNavigazione,
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('@/lib/sessione', () => ({
  useSessione: () => ({
    sessione: { user: { id: 'u1', email: 'luigi@example.com' } },
    caricamento: false,
    configurato: true,
  }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: jest.fn() }));
jest.mock('@/lib/ruolo', () => ({ ...jest.requireActual('@/lib/ruolo'), useRuolo: jest.fn() }));

const versione = '2026-12-08T18:00:00.123456+00:00';
const riga = {
  aggiornato_il: versione,
  fuso_orario: 'Europe/Rome',
  indirizzo: 'Via Vanvitelli 2',
  citta: 'Mercato San Severino',
  telefono: '+393338772310',
  whatsapp: null,
  instagram: 'galluccioparrucchieri',
  latitudine: null,
  longitudine: null,
  passo_minuti: 15,
  giorni_prenotabili: 60,
  minuti_preavviso: 30,
  ore_limite_modifica: 3,
  max_modifiche_giornaliere: 10,
  ora_promemoria_giorno_prima: '18:00:00',
  minuti_promemoria_prima: 60,
  patrono_nome: null,
  patrono_giorno: null,
  patrono_mese: null,
  carta_timbri: 10,
  carta_sconto_percento: 20,
  carta_premio_testo: 'su un prodotto a scelta',
  giorni_conferma: 7,
  ora_promemoria_conferma: '19:30:00',
};

function proprietario(si = true) {
  jest.mocked(useRuolo).mockReturnValue({
    stato: 'staff',
    ruolo: { proprietario: si, barbiereId: si ? null : 'b-dario' },
  } as StatoRuolo);
}

/** Il backend: la riga letta e, per l'update, quello che decide il test. */
function backend(update: (r: Richiesta) => { data: unknown; error: unknown }, letta = riga) {
  const finto = clientFinto({
    impostazioni_salone: (r) =>
      r.metodi.includes('update') ? update(r) : { data: letta, error: null },
  });
  jest.mocked(supabase).mockReturnValue(finto.client);
  return finto;
}

async function apri(schermata: ReactNode) {
  const client = creaClientDati();
  const predefinite = client.getDefaultOptions();
  client.setDefaultOptions({ ...predefinite, queries: { ...predefinite.queries, retry: false } });
  await render(<QueryClientProvider client={client}>{schermata}</QueryClientProvider>);
  return client;
}

const campo = (nome: string) => screen.getByLabelText(nome);

beforeEach(() => {
  jest.clearAllMocks();
  azzeraStatoRete();
  proprietario();
});

describe('salvataggio delle impostazioni', () => {
  it('scrive solo le colonne cambiate, con la versione letta', async () => {
    const finto = backend(() => ({ data: [{ aggiornato_il: 'nuova' }], error: null }));
    const cambi = cambiDaScrivere(
      { telefono: '+393338772310', instagram: 'a', latitudine: null },
      { telefono: '+393338772310', instagram: 'b', latitudine: null },
    );
    expect(cambi).toEqual({ instagram: 'b' });
    await expect(salvaImpostazioni(finto.client, versione, cambi)).resolves.toBe('nuova');
    expect(finto.chiamate.filter((c) => c.metodo === 'eq')[0]?.argomenti).toEqual([
      'aggiornato_il',
      versione,
    ]);
  });

  it('niente da scrivere: nessuna chiamata', async () => {
    const finto = backend(() => ({ data: [], error: null }));
    await expect(salvaImpostazioni(finto.client, versione, {})).resolves.toBe(versione);
    expect(finto.chiamate).toHaveLength(0);
  });

  it('nessuna riga toccata e versione diversa: un altro ha salvato prima', async () => {
    const finto = backend(() => ({ data: [], error: null }), { ...riga, aggiornato_il: 'altra' });
    await expect(salvaImpostazioni(finto.client, versione, { citta: 'X' })).rejects.toMatchObject({
      code: 'P0001',
      hint: 'impostazioni_cambiate',
    });
  });

  it('nessuna riga toccata e stessa versione: la policy ha detto no (ruolo tolto)', async () => {
    const finto = backend(() => ({ data: [], error: null }));
    await expect(salvaImpostazioni(finto.client, versione, { citta: 'X' })).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('dal nome del vincolo violato al campo del modulo', () => {
    const vincolo = (nome: string) => ({
      code: '23514',
      message: `new row for relation "impostazioni_salone" violates check constraint "${nome}"`,
    });
    expect(campoDelVincolo(vincolo('telefono_valido'))).toBe('telefono');
    expect(campoDelVincolo(vincolo('coordinate_insieme'))).toBe('posizione');
    expect(campoDelVincolo(vincolo('preavviso_entro_giorni_prenotabili'))).toBe('minutiPreavviso');
    expect(campoDelVincolo(vincolo('impostazioni_salone_passo_minuti_check'))).toBe('passoMinuti');
    expect(campoDelVincolo(vincolo('ora_promemoria_al_minuto'))).toBe('oraPromemoriaGiornoPrima');
    expect(campoDelVincolo({ code: '42501' })).toBeNull();
  });
});

describe('Contatti e mappa', () => {
  it('mostra i valori di adesso, il telefono leggibile', async () => {
    backend(() => ({ data: [], error: null }));
    await apri(<ContattiSalone />);
    expect(await screen.findByDisplayValue('+39 333 877 2310')).toBeOnTheScreen();
    expect(campo('Instagram').props.value).toBe('galluccioparrucchieri');
    expect(campo('WhatsApp').props.value).toBe('');
  });

  it('un formato sbagliato: errore sotto il campo e nessuna scrittura', async () => {
    const update = jest.fn(() => ({ data: [], error: null }));
    backend(update);
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await fireEvent.changeText(campo('Telefono'), '12ab');
    await fireEvent.changeText(campo('Posizione sulla mappa (facoltativa)'), 'Via Roma');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/con il prefisso/)).toBeOnTheScreen();
    expect(screen.getByText(/Incolla le coordinate/)).toBeOnTheScreen();
    expect(update).not.toHaveBeenCalled();
  });

  it('salva in formato del database e torna a Salone', async () => {
    const update = jest.fn((_r: Richiesta) => ({
      data: [{ aggiornato_il: 'nuova' }],
      error: null,
    }));
    backend(update);
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await fireEvent.changeText(campo('WhatsApp'), '333 877 2310');
    await fireEvent.changeText(campo('Instagram'), 'https://instagram.com/galluccio.parrucchieri');
    await fireEvent.changeText(campo('Posizione sulla mappa (facoltativa)'), '40.78123, 14.63745');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]?.[0].valori).toEqual({
      whatsapp: '+393338772310',
      instagram: 'galluccio.parrucchieri',
      latitudine: 40.78123,
      longitudine: 14.63745,
    });
  });

  it('un doppio tocco su Salva scrive una volta', async () => {
    let finisci: () => void = () => undefined;
    const update = jest.fn(
      () =>
        new Promise<{ data: unknown; error: unknown }>((ok) => {
          finisci = () => ok({ data: [{ aggiornato_il: 'nuova' }], error: null });
        }),
    );
    const finto = clientFinto({
      impostazioni_salone: (r) =>
        (r.metodi.includes('update') ? update() : { data: riga, error: null }) as never,
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await fireEvent.changeText(campo('Città'), 'Salerno');
    const salva = screen.getByRole('button', { name: 'Salva' });
    await fireEvent.press(salva);
    await fireEvent(campo('Città'), 'submitEditing');
    await fireEvent.press(salva);
    await act(async () => finisci());
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('un altro proprietario ha salvato prima: valori nuovi, le modifiche restano, lo dice', async () => {
    let letta = riga;
    const update = jest.fn((_r: Richiesta) => {
      if (update.mock.calls.length === 1) {
        letta = { ...riga, aggiornato_il: 'altra', citta: 'Salerno' };
        return { data: [], error: null };
      }
      return { data: [{ aggiornato_il: 'terza' }], error: null };
    });
    const finto = clientFinto({
      impostazioni_salone: (r) =>
        r.metodi.includes('update') ? update(r) : { data: letta, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('Mercato San Severino');
    await fireEvent.changeText(campo('Indirizzo'), 'Via Nuova 1');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/Qualcuno ha appena cambiato/)).toBeOnTheScreen();
    // La città cambiata dall'altro arriva, l'indirizzo scritto qui non si perde.
    expect(campo('Città').props.value).toBe('Salerno');
    expect(campo('Indirizzo').props.value).toBe('Via Nuova 1');
    expect(router.back).not.toHaveBeenCalled();
    // Il secondo "Salva" scrive solo l'indirizzo, con la versione nuova.
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(update.mock.calls[1]?.[0].valori).toEqual({ indirizzo: 'Via Nuova 1' });
    const versioni = finto.chiamate.filter((c) => c.metodo === 'eq').map((c) => c.argomenti[1]);
    expect(versioni.at(-1)).toBe('altra');
  });

  it('la cache mostrata subito lascia il posto alla rilettura, se non si è scritto niente', async () => {
    let letta = riga;
    const update = jest.fn((_r: Richiesta) => ({
      data: [{ aggiornato_il: 'nuova' }],
      error: null,
    }));
    const finto = clientFinto({
      impostazioni_salone: (r) =>
        r.metodi.includes('update') ? update(r) : { data: letta, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    const client = await apri(<ContattiSalone />);
    await screen.findByDisplayValue('Mercato San Severino');
    // Un altro proprietario salva: la rilettura (all'apertura o in sottofondo) porta la versione nuova.
    letta = { ...riga, aggiornato_il: 'altra', citta: 'Salerno' };
    await act(async () => {
      await client.refetchQueries();
    });
    expect(await screen.findByDisplayValue('Salerno')).toBeOnTheScreen();
    await fireEvent.changeText(campo('Indirizzo'), 'Via Nuova 1');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const versioni = finto.chiamate.filter((c) => c.metodo === 'eq').map((c) => c.argomenti[1]);
    expect(versioni).toEqual(['altra']);
  });

  it('una rilettura mentre si scrive non cancella il testo', async () => {
    let letta = riga;
    jest
      .mocked(supabase)
      .mockReturnValue(
        clientFinto({ impostazioni_salone: () => ({ data: letta, error: null }) }).client,
      );
    const client = await apri(<ContattiSalone />);
    await screen.findByDisplayValue('Mercato San Severino');
    await fireEvent.changeText(campo('Indirizzo'), 'Via Nuova 1');
    letta = { ...riga, aggiornato_il: 'altra', citta: 'Salerno' };
    await act(async () => {
      await client.refetchQueries();
      // Il render con la lettura nuova arriva dopo la fine della richiesta.
      await new Promise((fatto) => setTimeout(fatto, 50));
    });
    expect(
      client.getQueryData<{ versione: string }>(['gestionale', 'u1', 'impostazioni'])?.versione,
    ).toBe('altra');
    expect(campo('Indirizzo').props.value).toBe('Via Nuova 1');
    expect(campo('Città').props.value).toBe('Mercato San Severino');
  });

  it('il database rifiuta un valore: errore sotto il campo giusto', async () => {
    backend(() => ({
      data: null,
      error: { code: '23514', message: 'violates check constraint "instagram_valido"' },
    }));
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await fireEvent.changeText(campo('Instagram'), 'nuovo');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Il salone non accetta questo valore.')).toBeOnTheScreen();
  });

  it('senza rete: si guarda, Salva è spento e niente parte', async () => {
    const update = jest.fn(() => ({ data: [], error: null }));
    backend(update);
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await act(async () => segnaEsitoLettura({ message: 'TypeError: Network request failed' }));
    expect(screen.getByText(/Senza rete le impostazioni/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(update).not.toHaveBeenCalled();
  });

  it('la lettura non riesce: skeleton, "Riprova", poi il modulo', async () => {
    let rotto = true;
    const finto = clientFinto({
      impostazioni_salone: () =>
        rotto ? { data: null, error: { message: 'non disponibile' } } : { data: riga, error: null },
    });
    jest.mocked(supabase).mockReturnValue(finto.client);
    await apri(<ContattiSalone />);
    expect(screen.getByTestId('attesa-impostazioni')).toBeOnTheScreen();
    // Due tentativi automatici (riprovaSeServe), poi "Riprova".
    const riprova = await screen.findByRole('button', { name: 'Riprova' }, { timeout: 8000 });
    rotto = false;
    await fireEvent.press(riprova);
    expect(await screen.findByDisplayValue('+39 333 877 2310')).toBeOnTheScreen();
  }, 15000);

  it('un barbiere che apre l’indirizzo torna a Salone', async () => {
    proprietario(false);
    backend(() => ({ data: [], error: null }));
    await apri(<ContattiSalone />);
    expect(screen.getByText('deviato a /salone')).toBeOnTheScreen();
  });
});

describe('Santo patrono nei contatti', () => {
  it('si salva con nome, giorno e mese insieme', async () => {
    const update = jest.fn((_r: Richiesta) => ({
      data: [{ aggiornato_il: 'nuova' }],
      error: null,
    }));
    backend(update);
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await fireEvent.changeText(campo('Nome del santo'), 'San Matteo');
    await fireEvent.changeText(campo('Giorno della festa'), '21/9');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(update.mock.calls[0]?.[0].valori).toEqual({
      patrono_nome: 'San Matteo',
      patrono_giorno: 21,
      patrono_mese: 9,
    });
  });

  it('solo il nome: chiede il giorno', async () => {
    backend(() => ({ data: [], error: null }));
    await apri(<ContattiSalone />);
    await screen.findByDisplayValue('+39 333 877 2310');
    await fireEvent.changeText(campo('Nome del santo'), 'San Matteo');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText(/anche il giorno/)).toBeOnTheScreen();
  });
});

describe('Regole delle prenotazioni', () => {
  it('mostra i valori, i limiti del database e il fuso in sola lettura', async () => {
    backend(() => ({ data: [], error: null }));
    await apri(<RegolePrenotazioni />);
    expect(await screen.findByText('Europe/Rome')).toBeOnTheScreen();
    expect(campo('Un orario ogni quanti minuti').props.value).toBe('15');
    expect(campo('Il giorno prima, a che ora').props.value).toBe('18:00');
    expect(screen.getByText(/Da 5 a 60\./)).toBeOnTheScreen();
    expect(screen.getByText(/Da 0 a 168\./)).toBeOnTheScreen();
  });

  it('cambiare il passo avvisa che gli appuntamenti presi restano dove sono', async () => {
    backend(() => ({ data: [], error: null }));
    await apri(<RegolePrenotazioni />);
    await screen.findByText('Europe/Rome');
    expect(screen.queryByText(/restano dove sono/)).toBeNull();
    await fireEvent.changeText(campo('Un orario ogni quanti minuti'), '30');
    expect(screen.getByText(/restano dove sono/)).toBeOnTheScreen();
  });

  it('cambiare i promemoria avvisa che quelli già programmati restano', async () => {
    backend(() => ({ data: [], error: null }));
    await apri(<RegolePrenotazioni />);
    await screen.findByText('Europe/Rome');
    expect(screen.queryByText(/promemoria già/)).toBeNull();
    await fireEvent.changeText(campo('Il giorno prima, a che ora'), '19:00');
    expect(screen.getByText(/promemoria già/)).toBeOnTheScreen();
    await fireEvent.changeText(campo('Il giorno prima, a che ora'), '18:00');
    expect(screen.queryByText(/promemoria già/)).toBeNull();
    await fireEvent.changeText(campo('Quanti minuti prima dell’appuntamento'), '90');
    expect(screen.getByText(/promemoria già/)).toBeOnTheScreen();
  });

  it('il limite di disdetta cambiato arriva al database come numero, l’ora con i minuti', async () => {
    const update = jest.fn((_r: Richiesta) => ({
      data: [{ aggiornato_il: 'nuova' }],
      error: null,
    }));
    backend(update);
    await apri(<RegolePrenotazioni />);
    await screen.findByText('Europe/Rome');
    await fireEvent.changeText(campo('Fino a quante ore prima'), '24');
    await fireEvent.changeText(campo('Il giorno prima, a che ora'), '19');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(update.mock.calls[0]?.[0].valori).toEqual({
      ore_limite_modifica: 24,
      ora_promemoria_giorno_prima: '19:00',
    });
  });

  it('valori fuori dai limiti: errori sotto i campi, niente scrittura', async () => {
    const update = jest.fn(() => ({ data: [], error: null }));
    backend(update);
    await apri(<RegolePrenotazioni />);
    await screen.findByText('Europe/Rome');
    await fireEvent.changeText(campo('Un orario ogni quanti minuti'), '90');
    await fireEvent.changeText(campo('Si prenota fino a quanti giorni avanti'), '1');
    await fireEvent.changeText(campo('Almeno quanti minuti prima'), '2000');
    await fireEvent.press(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('Un numero da 5 a 60 minuti.')).toBeOnTheScreen();
    expect(screen.getByText(/meno dei giorni in cui si prenota/)).toBeOnTheScreen();
    expect(update).not.toHaveBeenCalled();
  });
});

describe('righe di Salone', () => {
  it('Contatti, Regole e Chi può entrare si aprono', () => {
    const accese = vociSalone({ proprietario: true, barbiereId: null })
      .flat()
      .filter((v) => v.rotta)
      .map((v) => v.chiave);
    expect(accese).toEqual([
      'servizi',
      'barbieri',
      'orari',
      'regole',
      'contatti',
      'accessi',
      'avvisi-telegram',
      'carta',
      'foto',
      'vetrina',
      'numeri',
      'calendari',
      'account',
    ]);
  });
});

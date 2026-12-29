// Le notifiche mentre l'app gira (montato una volta, nel layout principale; sul sito
// gestore.web.tsx non fa nulla):
// - con la sessione aperta, a ogni avvio e al ritorno in primo piano (al massimo ogni 10 minuti, o
//   subito se il permesso è cambiato), il telefono si registra o, col permesso spento, si toglie
//   (telefono.ts); è l'unico posto che lo fa al ritorno in primo piano;
// - al ritorno in primo piano gli appuntamenti si rileggono: una notifica arrivata con l'app in
//   sfondo (il salone ha annullato) non passa dal gestore delle notifiche in arrivo;
// - una notifica che arriva con l'app aperta si mostra, tranne l'esito appena visto in app;
// - il tocco su una notifica (anche ad app chiusa) apre il dettaglio dell'appuntamento o la carta
//   piena, o un avviso del salone; per lo staff l'agenda su quell'appuntamento o la fine giornata;
// - il canale Android "Salone" (avvisi ai barbieri) esiste solo con qualcuno dello staff, e un
//   avviso dello staff arrivato a chi ora non lo è si ignora (tipi.ts).
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router, useNavigationContainerRef, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { chiaviAppuntamenti, invalidaDopoModifica } from '@/lib/appuntamenti';
import { chiaviCarta } from '@/lib/carta';
import { chiaviGestionale } from '@/lib/gestionale/chiavi';
import { chiaviMieiAvvisi } from '@/lib/miei-avvisi';
import { useRuolo } from '@/lib/ruolo';

import {
  preparaCanaleSalone,
  registraTelefono,
  statoPermesso,
  type StatoPermesso,
} from './telefono';
import {
  datiNotifica,
  eAvvisoStaff,
  mostraInPrimoPiano,
  percorsoDellaNotifica,
  ricordaStaffSulTelefono,
  type DatiNotifica,
} from './tipi';

const ogniMs = 10 * 60_000;

Notifications.setNotificationHandler({
  handleNotification: async (notifica) => {
    const mostra = mostraInPrimoPiano(notifica.request.content.data);
    return {
      shouldShowBanner: mostra,
      shouldShowList: true,
      shouldPlaySound: mostra,
      shouldSetBadge: false,
    };
  },
});

/**
 * Una notifica arrivata (o toccata) dice che qualcosa è cambiato: la carta col premio, l'agenda dello
 * staff, o gli appuntamenti (elenco, card della Home e dettaglio), che così non mostrano "Sposta" su
 * un appuntamento annullato dal salone. L'agenda aperta lo sa già dal tempo reale: le altre sue
 * letture si segnano vecchie e si rileggono quando si aprono.
 */
function rileggi(client: QueryClient, idUtente: string | null, dati: DatiNotifica | null) {
  if (dati?.tipo === 'premio_pronto') {
    if (idUtente) void client.invalidateQueries({ queryKey: chiaviCarta.mia(idUtente) });
  } else if (dati?.tipo === 'avviso') {
    if (idUtente) void client.invalidateQueries({ queryKey: chiaviMieiAvvisi.miei(idUtente) });
  } else if (dati && eAvvisoStaff(dati.tipo)) {
    if (idUtente) void client.invalidateQueries({ queryKey: chiaviGestionale.agende(idUtente) });
  } else void invalidaDopoModifica(client);
}

type StatoPila = { routes: readonly { name: string; state?: unknown }[] };

/** La fine giornata è aperta, anche coperta da un'altra scheda del menu? */
function fineGiornataAperta(stato: unknown): boolean {
  return ((stato as StatoPila | undefined)?.routes ?? []).some(
    (rotta) => rotta.name === 'fine-giornata' || fineGiornataAperta(rotta.state),
  );
}

export function GestoreNotifiche() {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const client = useQueryClient();
  const statoRuolo = useRuolo().stato;
  // Staff sì o no solo quando si sa: in attesa o in errore resta quello di prima.
  const staff =
    statoRuolo === 'staff'
      ? true
      : statoRuolo === 'attesa' || statoRuolo === 'errore' || statoRuolo === 'codice'
        ? null
        : false;

  // Il ruolo serve al gestore delle notifiche in arrivo (fuori da React) e al canale "Salone".
  useEffect(() => {
    if (staff === null) return;
    ricordaStaffSulTelefono(staff);
    void preparaCanaleSalone(staff);
  }, [staff]);

  // Registrazione: all'avvio, a ogni nuovo accesso e al ritorno in primo piano (il cliente può aver
  // acceso o spento il permesso dalle impostazioni).
  // Un permesso cambiato dalle impostazioni si porta subito sul server, senza aspettare i 10 minuti:
  // altrimenti il postino crede attivo un telefono spento e non manda l'email (T2-11).
  const ultima = useRef<{ utente: string; quando: number } | null>(null);
  const permesso = useRef<StatoPermesso | null>(null);
  // Prima del codice il database rifiuta il telefono dello staff: si registra appena scritto.
  const aspettaCodice = statoRuolo === 'codice';
  useEffect(() => {
    if (idUtente === null || aspettaCodice) {
      ultima.current = null;
      return;
    }
    function registra() {
      void statoPermesso().then((stato) => {
        const cambiato = permesso.current !== null && permesso.current !== stato;
        permesso.current = stato;
        const adesso = Date.now();
        const prima = ultima.current;
        if (!cambiato && prima && prima.utente === idUtente && adesso - prima.quando < ogniMs)
          return;
        ultima.current = { utente: idUtente as string, quando: adesso };
        void registraTelefono(supabase());
      });
    }
    registra();
    const sotto = AppState.addEventListener('change', (stato) => {
      if (stato !== 'active') return;
      registra();
      // Con l'app in sfondo le notifiche arrivano senza passare da qui: un appuntamento annullato
      // dal salone resterebbe "prenotato" fino a 5 minuti. Rilegge solo ciò che è sullo schermo
      // (le altre letture si segnano vecchie), al massimo una lettura per ritorno; se il ritorno
      // in primo piano ne ha già avviata una, non la ripete.
      void client.invalidateQueries(
        { queryKey: chiaviAppuntamenti.tutti },
        { cancelRefetch: false },
      );
      // E la campanella: un avviso arrivato con l'app in sfondo accende il punto subito.
      void client.invalidateQueries({ queryKey: chiaviMieiAvvisi.tutti }, { cancelRefetch: false });
    });
    return () => sotto.remove();
  }, [idUtente, client, aspettaCodice]);

  useEffect(() => {
    const sotto = Notifications.addNotificationReceivedListener((notifica) => {
      rileggi(client, idUtente, datiNotifica(notifica?.request?.content?.data));
    });
    return () => sotto.remove();
  }, [client, idUtente]);

  // Il tocco: l'ultima risposta (anche quella che ha aperto l'app) una volta sola. Si riconosce dalla
  // notifica e dall'ora in cui è arrivata, non dal solo identificativo: su iPhone conferma,
  // promemoria e annullamento dello stesso appuntamento hanno lo stesso (il postino usa l'id
  // dell'appuntamento come collapse id), e il tocco su un secondo messaggio va aperto anche lui.
  const risposta = Notifications.useLastNotificationResponse();
  const gestita = useRef<string | null>(null);
  const navigazione = useNavigationContainerRef();
  // Le parti dell'app da cui lo staff è mandato all'agenda (SoloCliente, src/lib/ruolo/guardie.tsx).
  const parte: string | undefined = useSegments()[0];
  const parteDelCliente =
    parte === '(cliente)' || parte === 'appuntamenti' || parte === 'i-tuoi-avvisi';
  useEffect(() => {
    if (!risposta || risposta.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const chiave = `${risposta.notification.request.identifier}|${risposta.notification.date}`;
    if (gestita.current === chiave) return;
    const data = risposta.notification.request.content.data;
    const dati = datiNotifica(data);
    const avvisoStaff = dati !== null && eAvvisoStaff(dati.tipo);
    // All'avvio dal tocco il ruolo può non essere ancora letto: l'avviso dello staff aspetta.
    // Letto il ruolo, aspetta anche la deviazione dalla Home del cliente all'agenda, che parte nello
    // stesso momento: arrivando dopo, metterebbe l'agenda al posto di quello che il tocco ha aperto.
    if (avvisoStaff && (staff === null || (staff && parteDelCliente))) return;
    gestita.current = chiave;
    Notifications.clearLastNotificationResponse();
    const percorso = percorsoDellaNotifica(data, staff === true);
    if (!percorso) return;
    rileggi(client, idUtente, dati);
    // La fine giornata sta sopra l'agenda (il tasto indietro torna lì): prima si chiude quello che
    // c'è sopra il giorno. Se è già aperta, anche sotto un'altra scheda, si torna a quella: le
    // scelte non ancora confermate restano.
    if (dati?.tipo === 'fine_giornata') {
      if (fineGiornataAperta(navigazione.getRootState())) router.dismissTo(percorso);
      else {
        router.dismissTo('/agenda');
        router.navigate(percorso, { withAnchor: true });
      }
      return;
    }
    // La carta è una scheda del menu: si torna alle schede che ci sono, senza impilarne altre.
    if (dati?.tipo === 'premio_pronto') {
      router.dismissTo(percorso);
      return;
    }
    // Lo staff torna all'agenda che c'è già (chiudendo un dettaglio aperto) e la porta al giorno
    // dell'avviso: con `push` sopra l'agenda aperta se ne impilerebbe una seconda, mostrata come
    // finestra sopra il dettaglio, con le sue letture doppie.
    if (avvisoStaff) {
      router.dismissTo(percorso);
      return;
    }
    // Il dettaglio controlla da sé accesso e proprietà dell'appuntamento. Sotto c'è l'elenco: dopo
    // uno spostamento non resta il dettaglio del vecchio (come dai pannelli di Prenota).
    router.push(percorso, { withAnchor: true });
  }, [risposta, client, idUtente, staff, parteDelCliente, navigazione]);

  return null;
}

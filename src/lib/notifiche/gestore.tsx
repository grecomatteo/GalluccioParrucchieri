// Le notifiche mentre l'app gira (montato una volta, nel layout principale; sul sito
// gestore.web.tsx non fa nulla):
// - con la sessione aperta, a ogni avvio e al ritorno in primo piano (al massimo ogni 10 minuti, o
//   subito se il permesso è cambiato), il telefono si registra o, col permesso spento, si toglie
//   (telefono.ts); è l'unico posto che lo fa al ritorno in primo piano;
// - al ritorno in primo piano gli appuntamenti si rileggono: una notifica arrivata con l'app in
//   sfondo (il salone ha annullato) non passa dal gestore delle notifiche in arrivo;
// - una notifica che arriva con l'app aperta si mostra, tranne l'esito appena visto in app;
// - il tocco su una notifica (anche ad app chiusa) apre il dettaglio dell'appuntamento.
import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { chiaviAppuntamenti, invalidaDopoModifica } from '@/lib/appuntamenti';

import { registraTelefono, statoPermesso, type StatoPermesso } from './telefono';
import { mostraInPrimoPiano, percorsoDellaNotifica } from './tipi';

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

export function GestoreNotifiche() {
  const idUtente = useSessione().sessione?.user.id ?? null;
  const client = useQueryClient();

  // Registrazione: all'avvio, a ogni nuovo accesso e al ritorno in primo piano (il cliente può aver
  // acceso o spento il permesso dalle impostazioni).
  // Un permesso cambiato dalle impostazioni si porta subito sul server, senza aspettare i 10 minuti:
  // altrimenti il postino crede attivo un telefono spento e non manda l'email (T2-11).
  const ultima = useRef<{ utente: string; quando: number } | null>(null);
  const permesso = useRef<StatoPermesso | null>(null);
  useEffect(() => {
    if (idUtente === null) {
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
    });
    return () => sotto.remove();
  }, [idUtente, client]);

  // Una notifica arrivata (o toccata) dice che un appuntamento è cambiato: elenco, card della Home e
  // dettaglio si rileggono, così non mostrano "Sposta" su un appuntamento annullato dal salone.
  useEffect(() => {
    const sotto = Notifications.addNotificationReceivedListener(() => {
      void invalidaDopoModifica(client);
    });
    return () => sotto.remove();
  }, [client]);

  // Il tocco: l'ultima risposta (anche quella che ha aperto l'app) una volta sola. Si riconosce dalla
  // notifica e dall'ora in cui è arrivata, non dal solo identificativo: su iPhone conferma,
  // promemoria e annullamento dello stesso appuntamento hanno lo stesso (il postino usa l'id
  // dell'appuntamento come collapse id), e il tocco su un secondo messaggio va aperto anche lui.
  const risposta = Notifications.useLastNotificationResponse();
  const gestita = useRef<string | null>(null);
  useEffect(() => {
    if (!risposta || risposta.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const chiave = `${risposta.notification.request.identifier}|${risposta.notification.date}`;
    if (gestita.current === chiave) return;
    gestita.current = chiave;
    Notifications.clearLastNotificationResponse();
    const percorso = percorsoDellaNotifica(risposta.notification.request.content.data);
    if (!percorso) return;
    void invalidaDopoModifica(client);
    // Il dettaglio controlla da sé accesso e proprietà dell'appuntamento. Sotto c'è l'elenco: dopo
    // uno spostamento non resta il dettaglio del vecchio (come dai pannelli di Prenota).
    router.push(percorso, { withAnchor: true });
  }, [risposta, client]);

  return null;
}

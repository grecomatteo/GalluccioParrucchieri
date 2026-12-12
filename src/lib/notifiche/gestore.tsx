// Le notifiche mentre l'app gira (montato una volta, nel layout principale; sul sito
// gestore.web.tsx non fa nulla):
// - con la sessione aperta, a ogni avvio e al ritorno in primo piano (al massimo ogni 10 minuti), il
//   telefono si registra o, col permesso spento, si toglie (telefono.ts);
// - una notifica che arriva con l'app aperta si mostra, tranne l'esito appena visto in app;
// - il tocco su una notifica (anche ad app chiusa) apre il dettaglio dell'appuntamento.
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';

import { registraTelefono } from './telefono';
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

  // Registrazione: all'avvio, a ogni nuovo accesso e al ritorno in primo piano (il cliente può aver
  // acceso o spento il permesso dalle impostazioni).
  const ultima = useRef<{ utente: string; quando: number } | null>(null);
  useEffect(() => {
    if (idUtente === null) {
      ultima.current = null;
      return;
    }
    function registra() {
      const adesso = Date.now();
      const prima = ultima.current;
      if (prima && prima.utente === idUtente && adesso - prima.quando < ogniMs) return;
      ultima.current = { utente: idUtente as string, quando: adesso };
      void registraTelefono(supabase());
    }
    registra();
    const sotto = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') registra();
    });
    return () => sotto.remove();
  }, [idUtente]);

  // Il tocco: l'ultima risposta (anche quella che ha aperto l'app) una volta sola.
  const risposta = Notifications.useLastNotificationResponse();
  const gestita = useRef<string | null>(null);
  useEffect(() => {
    if (!risposta || risposta.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = risposta.notification.request.identifier;
    if (gestita.current === id) return;
    gestita.current = id;
    Notifications.clearLastNotificationResponse();
    const percorso = percorsoDellaNotifica(risposta.notification.request.content.data);
    // Il dettaglio controlla da sé accesso e proprietà dell'appuntamento.
    if (percorso) router.push(percorso);
  }, [risposta]);

  return null;
}

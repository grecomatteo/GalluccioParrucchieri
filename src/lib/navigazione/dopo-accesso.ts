// L'uscita dalle schermate di accesso. Un cliente torna dov'era (src/lib/ritorno.ts); lo staff va
// dritto all'agenda, senza passare dalla Home. Prima ci passava: la Home si apriva con la sua
// animazione e, a metà, la guardia la sostituiva con l'agenda. Su iPhone una pila di schermate
// montata durante l'animazione di un'altra può restare vuota finché non si cambia scheda
// (0.3.0-P26), quindi il cambio verso l'agenda è uno solo e senza animazione. Chi deve ancora
// scrivere il codice (secondo-fattore.ts) va prima a quella schermata.
import { router, useNavigation } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

import { codiceGiaScritto, serveCodice } from '@/lib/accesso/secondo-fattore';
import { clientDati } from '@/lib/dati/client';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { chiaviRuolo, eStaff, leggiRuolo } from '@/lib/ruolo';
import { inizioGestionale, paginaDelCodice } from '@/lib/ruolo/guardie';
import { supabase } from '@/lib/supabase';
import { entro } from '@/lib/tempo-massimo';

/**
 * Oltre, si va avanti come un cliente: se poi è staff ci pensa la guardia della Home. Con meno, su una
 * rete lenta chi lavora nel salone vedeva per qualche secondo la Home del cliente; intanto il pulsante
 * resta in caricamento. Se la lettura fallisce non si aspetta.
 */
export const secondiRuolo = 5;

/** Chi è appena entrato. La lettura serve comunque: le guardie la riusano. */
export async function chiEEntrato(): Promise<'cliente' | 'staff' | 'codice'> {
  try {
    return await entro(secondiRuolo, async () => {
      const { data } = await supabase().auth.getSession();
      const sessione = data.session;
      if (!sessione) return 'cliente';
      const id = sessione.user.id;
      if (serveCodice(sessione)) return 'codice';
      const ruolo = await clientDati.fetchQuery({
        queryKey: chiaviRuolo.ruolo(id),
        queryFn: () => leggiRuolo(supabase()),
        // Quella appena arrivata alla guardia va bene, tranne dopo il codice: se è di un attimo
        // prima dice ancora che manca, e lo si chiederebbe due volte.
        staleTime: codiceGiaScritto(sessione) ? 0 : 10_000,
      });
      if (ruolo.mancaCodice) return 'codice';
      return eStaff(ruolo) ? 'staff' : 'cliente';
    });
  } catch {
    return 'cliente';
  }
}

/** Da chiamare dopo un accesso riuscito. */
export function useEsciDallAccesso(): () => Promise<void> {
  const navigazione = useNavigation();
  return useCallback(async () => {
    const chi = await chiEEntrato();
    // Nell'attesa può essere tornato indietro da solo: è già dove voleva.
    if (!navigazione.isFocused()) return dimenticaRitorno();
    if (chi === 'cliente') return vaiDopoAccesso();
    if (Platform.OS !== 'web') {
      navigazione.setOptions({ animation: 'none' });
      // L'opzione deve arrivare alla schermata prima che la si tolga.
      await dueFotogrammi();
    }
    // La spiegazione delle notifiche (`vaiDopoAccesso`) viene dopo il codice, non prima.
    if (chi === 'codice') {
      if (router.canDismiss()) router.dismissAll();
      return router.replace(paginaDelCodice);
    }
    vaiDopoAccesso(inizioGestionale);
  }, [navigazione]);
}

function dueFotogrammi(): Promise<void> {
  return new Promise((fatto) => {
    requestAnimationFrame(() => requestAnimationFrame(() => fatto()));
  });
}

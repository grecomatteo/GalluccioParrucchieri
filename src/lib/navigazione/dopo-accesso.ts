// L'uscita dalle schermate di accesso. Un cliente torna dov'era (src/lib/ritorno.ts); lo staff va
// dritto all'agenda, senza passare dalla Home. Prima ci passava: la Home si apriva con la sua
// animazione e, a metà, la guardia la sostituiva con l'agenda. Su iPhone una pila di schermate
// montata durante l'animazione di un'altra può restare vuota finché non si cambia scheda
// (0.3.0-P26), quindi il cambio verso l'agenda è uno solo e senza animazione.
import { useNavigation } from 'expo-router';
import { useCallback } from 'react';
import { Platform } from 'react-native';

import { clientDati } from '@/lib/dati/client';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { chiaviRuolo, eStaff, leggiRuolo } from '@/lib/ruolo';
import { inizioGestionale } from '@/lib/ruolo/guardie';
import { supabase } from '@/lib/supabase';
import { entro } from '@/lib/tempo-massimo';

/**
 * Oltre, si va avanti come un cliente: se poi è staff ci pensa la guardia della Home. Con meno, su una
 * rete lenta chi lavora nel salone vedeva per qualche secondo la Home del cliente; intanto il pulsante
 * resta in caricamento. Se la lettura fallisce non si aspetta.
 */
export const secondiRuolo = 5;

/** Vero se chi è appena entrato è dello staff. La lettura serve comunque: le guardie la riusano. */
export async function appenaEntratoStaff(): Promise<boolean> {
  try {
    return await entro(secondiRuolo, async () => {
      const { data } = await supabase().auth.getSession();
      const id = data.session?.user.id;
      if (!id) return false;
      const ruolo = await clientDati.fetchQuery({
        queryKey: chiaviRuolo.ruolo(id),
        queryFn: () => leggiRuolo(supabase()),
        // Quella appena arrivata alla guardia va bene: non si rilegge.
        staleTime: 10_000,
      });
      return eStaff(ruolo);
    });
  } catch {
    return false;
  }
}

/** Da chiamare dopo un accesso riuscito. */
export function useEsciDallAccesso(): () => Promise<void> {
  const navigazione = useNavigation();
  return useCallback(async () => {
    const staff = await appenaEntratoStaff();
    // Nell'attesa può essere tornato indietro da solo: è già dove voleva.
    if (!navigazione.isFocused()) return dimenticaRitorno();
    if (!staff) return vaiDopoAccesso();
    if (Platform.OS !== 'web') {
      navigazione.setOptions({ animation: 'none' });
      // L'opzione deve arrivare alla schermata prima che la si tolga.
      await dueFotogrammi();
    }
    vaiDopoAccesso(inizioGestionale);
  }, [navigazione]);
}

function dueFotogrammi(): Promise<void> {
  return new Promise((fatto) => {
    requestAnimationFrame(() => requestAnimationFrame(() => fatto()));
  });
}

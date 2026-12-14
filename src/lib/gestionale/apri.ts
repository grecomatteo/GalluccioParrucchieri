// L'agenda aperta da un avviso dello staff (`/agenda?apri=<id>`, notifiche/tipi.ts): la notifica
// porta solo l'id dell'appuntamento, quindi si legge il dettaglio (le stesse regole di accesso di
// sempre) e l'agenda passa al giorno, nel fuso del salone, e al barbiere dell'appuntamento. Poi
// `apri` esce dall'indirizzo (indietro e ricarica non lo rifanno) e sopra si apre il dettaglio
// (`agenda/<id>`): chiuso il pannello, sotto c'è già il giorno giusto. Un id che non si legge
// (tolto, di nessuno, malformato) lascia l'agenda dov'è, senza dettaglio.
import { router } from 'expo-router';
import { useEffect } from 'react';

import { giornoNelSalone } from './giorni';

/** Quanto serve del dettaglio: la lettura di `useDettaglioAppuntamento(id)`. */
export type LetturaDaAprire = {
  data?: { inizio: Date; barbiereId: string } | undefined;
  isError: boolean;
};

/**
 * `parametro` è `apri` dell'indirizzo, `id` lo stesso già controllato (`parametroUuid`, `null` se
 * malformato), `lettura` il dettaglio di quell'id letto dalla schermata.
 */
export function useApriAppuntamento(
  parametro: string | undefined,
  id: string | null,
  fuso: string | undefined,
  lettura: LetturaDaAprire,
) {
  const dati = lettura.data;
  const errore = lettura.isError;
  useEffect(() => {
    if (parametro === undefined) return;
    if (id === null || errore) {
      router.setParams({ apri: undefined });
      return;
    }
    if (!dati || !fuso) return;
    const giorno = giornoNelSalone(dati.inizio, fuso);
    router.setParams({
      ...(giorno ? { giorno } : {}),
      barbiere: dati.barbiereId,
      vista: 'giorno',
      apri: undefined,
    });
    router.push({ pathname: '/agenda/[id]', params: { id } });
  }, [parametro, id, dati, errore, fuso]);
}

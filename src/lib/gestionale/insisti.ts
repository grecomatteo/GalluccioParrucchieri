// Le scritture che il server riconosce se arrivano due volte: se la risposta si perde si ripetono da
// sole, senza far aspettare chi ha il cliente davanti più di `secondiInTutto`.
import { entro, secondiInvio } from '@/lib/tempo-massimo';

import { esitoIncerto } from './timbri';

/** Quanto si aspetta prima di riprovare da soli, dopo una risposta persa. */
const attese = [600, 1500];
/** Tentativi e attese insieme: oltre si dice che l'esito non si sa. */
const secondiInTutto = 20;

/**
 * Un rifiuto del server è definitivo e passa subito; si ripete solo quando l'esito non si sa.
 * `incerto` serve a chi ha codici che `erroreDelSalone` non conosce: per lui sarebbero incerti.
 */
export async function insisti<T>(
  tenta: (segnale: AbortSignal) => Promise<T>,
  incerto: (errore: unknown) => boolean = esitoIncerto,
): Promise<T> {
  const fine = Date.now() + secondiInTutto * 1000;
  for (let volta = 0; ; volta++) {
    const restano = (fine - Date.now()) / 1000;
    try {
      return await entro(Math.min(secondiInvio, Math.max(restano, 1)), tenta);
    } catch (errore) {
      const attesa = attese[volta];
      if (attesa === undefined || !incerto(errore)) throw errore;
      if (Date.now() + attesa >= fine) throw errore;
      await new Promise((fatto) => setTimeout(fatto, attesa));
    }
  }
}

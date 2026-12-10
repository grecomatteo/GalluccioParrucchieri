// Card oro del prossimo appuntamento: servizio, barbiere, giorno e ora nel fuso del salone.
// In questa tappa non ha pulsanti (arrivano con la prenotazione, tappa 2).
import { CardEvidenziata, CardEvidenziataSkeleton } from '@/components/card-evidenziata';
import {
  cosaAppuntamento,
  prezzoBreve,
  quandoAppuntamento,
  type ProssimoAppuntamento as Appuntamento,
} from '@/lib/salone';

import { ErroreSezione } from './sezione';

type Props = {
  appuntamento: Appuntamento | null | undefined;
  fuso: string | undefined;
  errore: boolean;
  onRiprova: () => void;
};

export function ProssimoAppuntamento({ appuntamento, fuso, errore, onRiprova }: Props) {
  if (errore) return <ErroreSezione onRiprova={onRiprova} testID="errore-appuntamento" />;
  if (appuntamento === undefined || (appuntamento && !fuso)) return <CardEvidenziataSkeleton />;
  if (!appuntamento || !fuso) return null;
  let quando: string;
  try {
    quando = quandoAppuntamento(appuntamento, fuso);
  } catch {
    return <ErroreSezione onRiprova={onRiprova} testID="errore-appuntamento" />;
  }
  // Il prezzo grande in trasparenza è decorativo: scritto anche accanto al servizio, così si
  // legge e lo screen reader lo dice.
  const prezzo = prezzoBreve(appuntamento.prezzoCentesimi);
  const cosa = cosaAppuntamento(appuntamento);
  return (
    <CardEvidenziata
      testID="prossimo-appuntamento"
      etichetta="Prossimo appuntamento"
      titolo={quando}
      sottotitolo={prezzo ? `${cosa} · ${prezzo}` : cosa}
      numeroDiSfondo={prezzo}
    />
  );
}

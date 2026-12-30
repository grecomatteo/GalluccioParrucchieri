// Il prossimo appuntamento in Home: la card oro condivisa con l'elenco, con "Aggiungi al
// calendario" e "Sposta" (schermata 14 delle anteprime). Se l'appuntamento non si può più
// spostare dall'app (oltre il limite, `ore_limite_modifica` del salone, la stessa regola di
// `modificabile_fino` sul server, o con il servizio disattivato) al posto di "Sposta" c'è
// "Dettagli", che spiega perché e come contattare il salone. Finché le regole non arrivano il
// limite è l'inizio: la schermata dello spostamento ricontrolla con il server e, se serve, porta
// al dettaglio.
import { router } from 'expo-router';

import { CardProssimoAppuntamento } from '@/components/appuntamenti/card-prossimo-appuntamento';
import { CardEvidenziataSkeleton } from '@/components/card-evidenziata';
import { limiteDaRegole } from '@/lib/appuntamenti';
import { useRegole } from '@/lib/prenotazione';
import {
  partiNelFuso,
  type Contatti,
  type ProssimoAppuntamento as Appuntamento,
} from '@/lib/salone';

import { ErroreSezione } from '@/components/errore-sezione';

type Props = {
  appuntamento: Appuntamento | null | undefined;
  fuso: string | undefined;
  /** Per l'indirizzo nell'evento del calendario; null finché non arrivano. */
  contatti: Contatti | null;
  errore: boolean;
  onRiprova: () => void;
};

export function ProssimoAppuntamento({ appuntamento, fuso, contatti, errore, onRiprova }: Props) {
  if (errore) return <ErroreSezione onRiprova={onRiprova} testID="errore-appuntamento" />;
  if (appuntamento === undefined || (appuntamento && !fuso)) return <CardEvidenziataSkeleton />;
  if (!appuntamento || !fuso) return null;
  // Un fuso che il telefono non conosce: meglio l'errore con "Riprova" che una schermata rotta.
  try {
    partiNelFuso(appuntamento.inizio, fuso);
  } catch {
    return <ErroreSezione onRiprova={onRiprova} testID="errore-appuntamento" />;
  }
  return <CardInHome appuntamento={appuntamento} fuso={fuso} contatti={contatti} />;
}

function CardInHome({
  appuntamento,
  fuso,
  contatti,
}: {
  appuntamento: Appuntamento;
  fuso: string;
  contatti: Contatti | null;
}) {
  const regole = useRegole();
  const id = appuntamento.id;
  return (
    <CardProssimoAppuntamento
      testID="prossimo-appuntamento"
      appuntamento={{
        ...appuntamento,
        modificabileFino: limiteDaRegole(appuntamento.inizio, regole.data?.oreLimiteModifica),
      }}
      fuso={fuso}
      contatti={contatti}
      pillola="sposta"
      onSposta={() => router.push({ pathname: '/appuntamenti/sposta', params: { id } })}
      onDettagli={() => router.push(`/appuntamenti/${id}`)}
    />
  );
}

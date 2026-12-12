// Spostare un appuntamento: il passo 2 della prenotazione da solo, con il servizio
// dell'appuntamento e il suo barbiere già scelto (si può cambiare, il servizio no: T2-04). Si apre
// dal dettaglio con "Sposta"; se l'appuntamento non si può più spostare (annullato, passato,
// oltre il limite, servizio spento) si torna al dettaglio, che dice perché.
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, type ReactElement } from 'react';

import {
  chiunque,
  etichettaSpostamento,
  PassoOrario,
} from '@/components/prenotazione/passo-orario';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
import { modificabile, useMieiAppuntamenti, useRileggiSeManca } from '@/lib/appuntamenti';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { adessoServer } from '@/lib/orologio';
import { parametroId, parametroUuid } from '@/lib/prenotazione/parametri';
import { ricordaRitorno } from '@/lib/ritorno';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

const titolo = 'Con chi, quando?';

export default function Sposta() {
  const router = useRouter();
  // `navigation.setParams` cambia i parametri di questa schermata (il barbiere scelto resta
  // ricaricando la pagina sul sito).
  const navigation = useNavigation();
  const parametri = useLocalSearchParams<{
    id?: string | string[];
    barbiere?: string | string[];
  }>();
  const id = parametroUuid(parametri.id);
  const indietro = () => tornaIndietro(id ? `/appuntamenti/${id}` : '/appuntamenti');
  const attesa = (
    <SchermataPassoSkeleton
      passo={2}
      titolo={titolo}
      etichetta={etichettaSpostamento}
      onIndietro={indietro}
    />
  );

  useEffect(() => {
    if (id === null) router.replace('/appuntamenti');
  }, [id, router]);

  return (
    <RichiedeAccesso scheda="appuntamenti" attesa={attesa}>
      {id === null ? (
        attesa
      ) : (
        <Spostamento
          id={id}
          barbiereScelto={parametroId(parametri.barbiere)}
          attesa={attesa}
          onIndietro={indietro}
          onCambiaBarbiere={(b) => navigation.setParams({ barbiere: b } as never)}
          onNonSpostabile={() => router.replace(`/appuntamenti/${id}`)}
          onSpostato={(nuovo) =>
            // La conferma prende il posto di questa schermata: "indietro" non torna a un orario
            // ormai preso.
            router.replace({ pathname: '/appuntamenti/spostato', params: { id: nuovo, da: id } })
          }
          onAccesso={() => {
            ricordaRitorno('appuntamenti');
            router.replace('/accesso');
          }}
        />
      )}
    </RichiedeAccesso>
  );
}

function Spostamento({
  id,
  barbiereScelto,
  attesa,
  onIndietro,
  onCambiaBarbiere,
  onNonSpostabile,
  onSpostato,
  onAccesso,
}: {
  id: string;
  barbiereScelto: string | null;
  attesa: ReactElement;
  onIndietro: () => void;
  onCambiaBarbiere: (barbiere: string) => void;
  onNonSpostabile: () => void;
  onSpostato: (nuovo: string) => void;
  onAccesso: () => void;
}) {
  const miei = useMieiAppuntamenti();
  const trovato = miei.data?.find((a) => a.id === id);
  useRileggiSeManca(miei, trovato !== undefined);
  // Si decide con una lettura fatta dopo l'apertura: una cache vecchia potrebbe non saperlo.
  const letto = miei.isFetchedAfterMount || trovato !== undefined;
  const spostabile =
    trovato !== undefined &&
    trovato.stato === 'prenotato' &&
    trovato.servizio.attivo &&
    modificabile(trovato, adessoServer());
  // Una lettura fallita senza dati porta anche lei al dettaglio, che ha "Riprova".
  const nonSpostabile =
    (letto && !miei.isFetching && !spostabile) || (miei.isError && trovato === undefined);

  // Una volta sola: la schermata se ne va, ma potrebbe ridisegnarsi prima.
  const uscito = useRef(false);
  useEffect(() => {
    if (!nonSpostabile || uscito.current) return;
    uscito.current = true;
    onNonSpostabile();
  }, [nonSpostabile, onNonSpostabile]);

  // Finché l'appuntamento non è letto (o se non si può spostare) resta lo skeleton: il dettaglio
  // dice perché.
  if (!spostabile || !trovato) return attesa;
  return (
    <PassoOrario
      servizio={trovato.servizio.id}
      barbiere={barbiereScelto ?? trovato.barbiere.id ?? chiunque}
      spostando={trovato}
      onCambiaBarbiere={onCambiaBarbiere}
      onIndietro={onIndietro}
      onServizioNonValido={onNonSpostabile}
      onAppuntamentoCambiato={onNonSpostabile}
      onAccesso={onAccesso}
      onPrenotato={({ id: nuovo }) => onSpostato(nuovo)}
    />
  );
}

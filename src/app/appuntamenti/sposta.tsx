// Spostare un appuntamento: il passo 2 della prenotazione da solo, con il servizio
// dell'appuntamento e il suo barbiere già scelto (si può cambiare, il servizio no: T2-04). Si apre
// dal dettaglio e dalla card della Home con "Sposta"; se l'appuntamento non si può più spostare (annullato, passato,
// oltre il limite, servizio spento) si torna al dettaglio, che dice perché.
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import {
  chiunque,
  etichettaSpostamento,
  PassoOrario,
} from '@/components/prenotazione/passo-orario';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
import {
  siPuoSpostare,
  useMieiAppuntamenti,
  useRileggiSeManca,
  type Appuntamento,
} from '@/lib/appuntamenti';
import { TitoloPagina } from '@/components/titolo-pagina';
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
    <>
      <TitoloPagina titolo="Sposta l’appuntamento" />
      <RichiedeAccesso scheda="appuntamenti" attesa={attesa}>
        {id === null ? (
          attesa
        ) : (
          // Una schermata per appuntamento: con un altro id si riparte da capo, mai con quello di
          // prima fissato nello stato.
          <Spostamento
            key={id}
            id={id}
            barbiereScelto={parametroId(parametri.barbiere)}
            attesa={attesa}
            onIndietro={indietro}
            onCambiaBarbiere={(b) => navigation.setParams({ barbiere: b } as never)}
            // Al dettaglio che c'è già sotto (o al suo posto, aperta da un indirizzo): mai due
            // dettagli uguali nella pila.
            onNonSpostabile={() => router.dismissTo(`/appuntamenti/${id}`)}
            onSpostato={(nuovo) => {
              // Sotto la conferma resta l'elenco, non il dettaglio del vecchio (ormai spostato) né
              // questa schermata: "indietro" e il gesto di iPhone non tornano a un orario preso.
              router.dismissTo('/appuntamenti');
              router.push({ pathname: '/appuntamenti/spostato', params: { id: nuovo, da: id } });
            }}
            // L'altro appuntamento che si sovrappone si apre sopra: indietro si torna a spostare.
            // Spostando, senza l'id il pulsante non c'è (PassoOrario).
            onVediAppuntamento={(altro) => {
              if (altro) router.push(`/appuntamenti/${altro}`);
            }}
            onAccesso={() => {
              ricordaRitorno('appuntamenti');
              router.replace('/accesso');
            }}
          />
        )}
      </RichiedeAccesso>
    </>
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
  onVediAppuntamento,
}: {
  id: string;
  barbiereScelto: string | null;
  attesa: ReactElement;
  onIndietro: () => void;
  onCambiaBarbiere: (barbiere: string) => void;
  onNonSpostabile: () => void;
  onSpostato: (nuovo: string) => void;
  onAccesso: () => void;
  onVediAppuntamento: (id: string | null) => void;
}) {
  const miei = useMieiAppuntamenti();
  const trovato = miei.data?.find((a) => a.id === id);
  useRileggiSeManca(miei, trovato !== undefined);
  // Si decide con una lettura fatta dopo l'apertura, o con una cache ancora fresca: una cache
  // vecchia potrebbe non sapere che il salone l'ha annullato (notifica arrivata con l'app in
  // sfondo, che invalida gli appuntamenti al ritorno). Una rilettura fallita conta come fatta.
  const letto = miei.isFetchedAfterMount || (trovato !== undefined && !miei.isStale);
  const spostabile = trovato !== undefined && siPuoSpostare(trovato, adessoServer());
  // L'appuntamento si fissa la prima volta che è spostabile: dopo, la cache può cambiare (lo
  // spostamento appena riuscito segna il vecchio come spostato, un altro telefono lo disdice) e
  // non deve portare via la schermata. Lo spostamento di un appuntamento cambiato nel frattempo lo
  // rifiuta il server, e allora si torna al dettaglio.
  const [daSpostare, setDaSpostare] = useState<Appuntamento | null>(null);
  if (daSpostare === null && spostabile && letto) setDaSpostare(trovato);
  // Una lettura fallita senza dati porta anche lei al dettaglio, che ha "Riprova".
  const nonSpostabile =
    daSpostare === null &&
    !spostabile &&
    ((letto && !miei.isFetching) || (miei.isError && trovato === undefined));

  // Una volta sola: la schermata se ne va, ma potrebbe ridisegnarsi prima.
  const uscito = useRef(false);
  useEffect(() => {
    if (!nonSpostabile || uscito.current) return;
    uscito.current = true;
    onNonSpostabile();
  }, [nonSpostabile, onNonSpostabile]);

  // Finché l'appuntamento non è letto (o se non si può spostare) resta lo skeleton: il dettaglio
  // dice perché.
  const a = daSpostare ?? (spostabile && letto ? trovato : null);
  if (!a) return attesa;
  return (
    <PassoOrario
      servizio={a.servizio.id}
      barbiere={barbiereScelto ?? a.barbiere.id ?? chiunque}
      spostando={a}
      onCambiaBarbiere={onCambiaBarbiere}
      onIndietro={onIndietro}
      onServizioNonValido={onNonSpostabile}
      onAppuntamentoCambiato={onNonSpostabile}
      onAccesso={onAccesso}
      onVediAppuntamento={onVediAppuntamento}
      onPrenotato={({ id: nuovo }) => {
        uscito.current = true;
        onSpostato(nuovo);
      }}
    />
  );
}

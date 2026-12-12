// Passo 1 della prenotazione: il servizio. Chi non è entrato passa dall'accesso e torna qui.
import { router, useLocalSearchParams } from 'expo-router';

import { chiunque } from '@/components/prenotazione/passo-orario';
import { PassoServizio } from '@/components/prenotazione/passo-servizio';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroId } from '@/lib/prenotazione/parametri';
import { metadatiPrivati } from '@/lib/salone/sito';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

export default function Prenota() {
  const { servizio } = useLocalSearchParams<{ servizio?: string | string[] }>();
  return (
    <RichiedeAccesso
      scheda="prenota"
      attesa={<SchermataPassoSkeleton passo={1} titolo="Cosa facciamo?" />}
    >
      <PassoServizio
        iniziale={parametroId(servizio)}
        onIndietro={() => tornaIndietro('/')}
        // Con l'elenco sotto (`withAnchor`): dopo uno spostamento da lì la conferma torna
        // all'elenco, non al dettaglio del vecchio.
        onVediAppuntamento={(id) => router.push(`/appuntamenti/${id}`, { withAnchor: true })}
        onContinua={(id) =>
          router.push({
            pathname: '/prenota/orario',
            params: { servizio: id, barbiere: chiunque },
          })
        }
      />
    </RichiedeAccesso>
  );
}

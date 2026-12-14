// Passo 1 della prenotazione: il servizio. Chi non è entrato passa dall'accesso e torna qui.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef } from 'react';

import { chiunque } from '@/components/prenotazione/passo-orario';
import { PassoServizio } from '@/components/prenotazione/passo-servizio';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
import { TitoloPagina } from '@/components/titolo-pagina';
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
  // Due tocchi veloci su "Continua" aprono un solo passo 2; tornando qui si può continuare di nuovo
  // (come "Fine" della conferma).
  const avanti = useRef(false);
  useFocusEffect(
    useCallback(() => {
      avanti.current = false;
    }, []),
  );
  return (
    <>
      <TitoloPagina titolo="Prenota" />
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
          onContinua={(id) => {
            if (avanti.current) return;
            avanti.current = true;
            router.push({
              pathname: '/prenota/orario',
              params: { servizio: id, barbiere: chiunque },
            });
          }}
        />
      </RichiedeAccesso>
    </>
  );
}

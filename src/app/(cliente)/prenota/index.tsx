// Passo 1 della prenotazione: il servizio. Chi non è entrato passa dall'accesso e torna qui.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef } from 'react';

import { chiunque } from '@/components/prenotazione/passo-orario';
import { ConBarbiere } from '@/components/prenotazione/con-barbiere';
import { PassoServizio } from '@/components/prenotazione/passo-servizio';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useScordaCambiandoScheda, useTornaDaPrenota } from '@/lib/navigazione/prenota';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroId, parametroUuid } from '@/lib/prenotazione/parametri';
import { ritornoPrenota } from '@/lib/ritorno';
import { metadatiPrivati } from '@/lib/salone/sito';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

export default function Prenota() {
  const parametri = useLocalSearchParams<{
    servizio?: string | string[];
    barbiere?: string | string[];
  }>();
  // Da "Prenota con Andrea" (I nostri lavori): arriva già scelto al passo 2.
  const barbiere = parametroUuid(parametri.barbiere);
  // Due tocchi veloci su "Continua" aprono un solo passo 2; tornando qui si può continuare di nuovo
  // (come "Fine" della conferma).
  const avanti = useRef(false);
  useFocusEffect(
    useCallback(() => {
      avanti.current = false;
    }, []),
  );
  const indietro = useTornaDaPrenota();
  useScordaCambiandoScheda('barbiere');
  return (
    <>
      <TitoloPagina titolo="Prenota" />
      <RichiedeAccesso
        scheda={ritornoPrenota(barbiere)}
        attesa={<SchermataPassoSkeleton passo={1} titolo="Cosa facciamo?" />}
      >
        <PassoServizio
          iniziale={parametroId(parametri.servizio)}
          sopra={
            barbiere ? (
              <ConBarbiere
                id={barbiere}
                onChiunque={() => router.setParams({ barbiere: undefined })}
              />
            ) : null
          }
          onIndietro={indietro}
          // Con l'elenco sotto (`withAnchor`): dopo uno spostamento da lì la conferma torna
          // all'elenco, non al dettaglio del vecchio.
          onVediAppuntamento={(id) => router.push(`/appuntamenti/${id}`, { withAnchor: true })}
          onContinua={(id) => {
            if (avanti.current) return;
            avanti.current = true;
            router.push({
              pathname: '/prenota/orario',
              params: { servizio: id, barbiere: barbiere ?? chiunque },
            });
          }}
        />
      </RichiedeAccesso>
    </>
  );
}

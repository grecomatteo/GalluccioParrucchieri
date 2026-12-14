// Passo 2 della prenotazione: barbiere, giorno e ora. I parametri si controllano qui e nel passo:
// un servizio che non esiste (o non è più prenotabile) riporta al passo 1, mai a un errore.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { chiunque, PassoOrario } from '@/components/prenotazione/passo-orario';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroId } from '@/lib/prenotazione/parametri';
import { ricordaRitorno } from '@/lib/ritorno';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

const titolo = 'Con chi, quando?';

export default function Orario() {
  const parametri = useLocalSearchParams<{
    servizio?: string | string[];
    barbiere?: string | string[];
  }>();
  const servizio = parametroId(parametri.servizio);
  const barbiere = parametroId(parametri.barbiere) ?? chiunque;

  const alPassoUno = useCallback(() => router.replace('/prenota'), []);
  useEffect(() => {
    if (servizio === null) alPassoUno();
  }, [servizio, alPassoUno]);

  return (
    <>
      <TitoloPagina titolo="Prenota" />
      <RichiedeAccesso
        scheda="prenota"
        attesa={<SchermataPassoSkeleton passo={2} titolo={titolo} />}
      >
        {servizio === null ? (
          <SchermataPassoSkeleton passo={2} titolo={titolo} />
        ) : (
          <PassoOrario
            servizio={servizio}
            barbiere={barbiere}
            onCambiaBarbiere={(b) => router.setParams({ barbiere: b })}
            onIndietro={() => tornaIndietro({ pathname: '/prenota', params: { servizio } })}
            onServizioNonValido={alPassoUno}
            // Si apre sopra il passo 2, con l'elenco sotto (`withAnchor`, come da Prenota): indietro
            // dal dettaglio all'elenco e poi qui.
            onVediAppuntamento={(id) =>
              id
                ? router.push(`/appuntamenti/${id}`, { withAnchor: true })
                : router.push('/appuntamenti')
            }
            onAccesso={() => {
              ricordaRitorno('prenota');
              router.replace('/accesso');
            }}
            // Il passo 2 lascia il posto alla conferma: "indietro" da lì non torna a un orario
            // ormai preso.
            onPrenotato={({ id }) =>
              router.replace({ pathname: '/prenota/confermato', params: { id } })
            }
          />
        )}
      </RichiedeAccesso>
    </>
  );
}

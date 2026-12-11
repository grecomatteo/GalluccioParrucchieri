// Passo 2 della prenotazione: barbiere, giorno e ora. I parametri si controllano qui e nel passo:
// un servizio che non esiste (o non è più prenotabile) riporta al passo 1, mai a un errore.
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { chiunque, PassoOrario } from '@/components/prenotazione/passo-orario';
import { SchermataPassoSkeleton } from '@/components/prenotazione/schermata-passo';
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
    <RichiedeAccesso scheda="prenota" attesa={<SchermataPassoSkeleton passo={2} titolo={titolo} />}>
      {servizio === null ? (
        <SchermataPassoSkeleton passo={2} titolo={titolo} />
      ) : (
        <PassoOrario
          servizio={servizio}
          barbiere={barbiere}
          onCambiaBarbiere={(b) => router.setParams({ barbiere: b })}
          onIndietro={() => tornaIndietro({ pathname: '/prenota', params: { servizio } })}
          onServizioNonValido={alPassoUno}
          onAccesso={() => {
            ricordaRitorno('prenota');
            router.replace('/accesso');
          }}
          // La conferma (passo 3) arriva con la PR successiva: intanto si torna alla Home, che
          // mostra il nuovo prossimo appuntamento (cache invalidata da usePrenota).
          onPrenotato={() => {
            // La pila di Prenota torna al passo 1 (anche aperta da un indirizzo, senza nulla
            // dietro): chi rientra nella scheda riparte da capo, non da un passo bloccato.
            if (router.canDismiss()) router.dismissAll();
            else router.replace('/prenota');
            router.navigate('/');
          }}
        />
      )}
    </RichiedeAccesso>
  );
}

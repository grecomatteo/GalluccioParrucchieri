// Dettaglio di un appuntamento, con la disdetta. Un id che non è un uuid riporta all'elenco; un id
// valido ma non suo (o inesistente) lo gestisce il dettaglio con "Non lo trovo": la lettura passa
// da `miei_appuntamenti`, che restituisce solo gli appuntamenti di chi è entrato.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { DettaglioAppuntamento, DettaglioSkeleton } from '@/components/appuntamenti/dettaglio';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { ricordaRitorno } from '@/lib/ritorno';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Appuntamento() {
  const router = useRouter();
  const parametri = useLocalSearchParams<{ id?: string | string[] }>();
  const id = parametroUuid(parametri.id);

  useEffect(() => {
    if (id === null) router.replace('/appuntamenti');
  }, [id, router]);

  const indietro = () => tornaIndietro('/appuntamenti');
  const attesa = <DettaglioSkeleton onIndietro={indietro} />;
  return (
    <>
      <TitoloPagina titolo="Appuntamento" />
      <RichiedeAccesso scheda="appuntamenti" attesa={attesa}>
        {id === null ? (
          attesa
        ) : (
          <DettaglioAppuntamento
            id={id}
            onIndietro={indietro}
            onDisdetto={() =>
              router.dismissTo({ pathname: '/appuntamenti', params: { disdetto: id } })
            }
            onAccesso={() => {
              ricordaRitorno('appuntamenti');
              router.replace('/accesso');
            }}
            onSposta={(daSpostare) =>
              router.push({ pathname: '/appuntamenti/sposta', params: { id: daSpostare } })
            }
            // Riprenotare è una prenotazione nuova: si va nella scheda Prenota (passo 2, o passo 1
            // se il servizio non c'è più o ce n'è già uno in programma).
            onRiprenota={({ servizio, barbiere }) =>
              servizio
                ? router.navigate({ pathname: '/prenota/orario', params: { servizio, barbiere } })
                : router.navigate('/prenota')
            }
          />
        )}
      </RichiedeAccesso>
    </>
  );
}

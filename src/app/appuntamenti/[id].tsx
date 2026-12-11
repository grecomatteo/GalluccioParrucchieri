// Dettaglio di un appuntamento, con la disdetta. Un id che non è un uuid riporta all'elenco; un id
// valido ma non suo (o inesistente) lo gestisce il dettaglio con "Non lo trovo": la lettura passa
// da `miei_appuntamenti`, che restituisce solo gli appuntamenti di chi è entrato.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { DettaglioAppuntamento, DettaglioSkeleton } from '@/components/appuntamenti/dettaglio';
import { chiunque } from '@/components/prenotazione/passo-orario';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroId } from '@/lib/prenotazione/parametri';
import { ricordaRitorno } from '@/lib/ritorno';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Appuntamento() {
  const router = useRouter();
  const parametri = useLocalSearchParams<{ id?: string | string[] }>();
  const letto = parametroId(parametri.id);
  const id = letto === chiunque ? null : letto;

  useEffect(() => {
    if (id === null) router.replace('/appuntamenti');
  }, [id, router]);

  const indietro = () => tornaIndietro('/appuntamenti');
  const attesa = <DettaglioSkeleton onIndietro={indietro} />;
  return (
    <RichiedeAccesso scheda="appuntamenti" attesa={attesa}>
      {id === null ? (
        attesa
      ) : (
        <DettaglioAppuntamento
          id={id}
          onIndietro={indietro}
          onDisdetto={() =>
            router.dismissTo({ pathname: '/appuntamenti', params: { avviso: 'disdetto' } })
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

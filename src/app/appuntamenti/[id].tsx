// Dettaglio di un appuntamento, con la disdetta. Un id che non è un uuid riporta all'elenco; un id
// valido ma non suo (o inesistente) lo gestisce il dettaglio con "Appuntamento non trovato": la lettura passa
// da `miei_appuntamenti`, che restituisce solo gli appuntamenti di chi è entrato.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { DettaglioAppuntamento, DettaglioSkeleton } from '@/components/appuntamenti/dettaglio';
import { TitoloPagina } from '@/components/titolo-pagina';
import { chiudiSessioneRifiutata } from '@/lib/accesso/uscita';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroUuid, rottaRiprenota } from '@/lib/prenotazione/parametri';
import { ritornoAppuntamento } from '@/lib/ritorno';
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
      <RichiedeAccesso scheda={ritornoAppuntamento(id)} attesa={attesa}>
        {id === null ? (
          attesa
        ) : (
          <DettaglioAppuntamento
            id={id}
            onIndietro={indietro}
            onDisdetto={() =>
              router.dismissTo({ pathname: '/appuntamenti', params: { disdetto: id } })
            }
            onAccesso={() => void chiudiSessioneRifiutata()}
            onSposta={(daSpostare) =>
              router.push({ pathname: '/appuntamenti/sposta', params: { id: daSpostare } })
            }
            // Al posto di questo: "indietro" torna all'elenco, non a quello vecchio.
            onNuovo={(nuovo) =>
              router.replace({ pathname: '/appuntamenti/[id]', params: { id: nuovo } })
            }
            onRiprenota={(come) => router.navigate(rottaRiprenota(come))}
          />
        )}
      </RichiedeAccesso>
    </>
  );
}

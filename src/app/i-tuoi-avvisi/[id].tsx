// Un avviso ricevuto. Un id che non è un uuid riporta all'elenco; uno di un altro account lo gestisce
// il dettaglio: `miei_avvisi` restituisce solo quelli di chi è entrato.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { DettaglioAvvisoSkeleton, DettaglioMioAvviso } from '@/components/miei-avvisi/dettaglio';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { ritornoAvviso } from '@/lib/ritorno';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function MioAvviso() {
  const router = useRouter();
  const id = parametroUuid(useLocalSearchParams<{ id?: string | string[] }>().id);
  useEffect(() => {
    if (id === null) router.dismissTo('/i-tuoi-avvisi');
  }, [id, router]);

  const indietro = () => tornaIndietro('/i-tuoi-avvisi');
  const attesa = <DettaglioAvvisoSkeleton onIndietro={indietro} />;
  return (
    <>
      <TitoloPagina titolo="Novità dal salone" />
      <RichiedeAccesso scheda={ritornoAvviso(id)} attesa={attesa}>
        {id === null ? (
          attesa
        ) : (
          <DettaglioMioAvviso
            id={id}
            onIndietro={indietro}
            // Prenota è una scheda del menu: si torna alle schede che ci sono, senza impilarne
            // altre. La vetrina è una pagina a sé e si apre sopra.
            onAzione={(azione) =>
              azione === 'prenota' ? router.dismissTo('/prenota') : router.navigate('/vetrina')
            }
          />
        )}
      </RichiedeAccesso>
    </>
  );
}

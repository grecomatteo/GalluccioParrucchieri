// Una foto dei lavori intera. Fuori dai motori di ricerca: se chi compare ci ripensa e la foto si
// toglie, non deve restare un risultato con il suo indirizzo.
import { router, useLocalSearchParams } from 'expo-router';

import { DettaglioLavoro, DettaglioLavoroSkeleton } from '@/components/lavori/dettaglio-lavoro';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { parametroUuid, rottaPrenotaCon } from '@/lib/prenotazione/parametri';
import { usePaginaMontata } from '@/theme';

export function generateMetadata() {
  return metadatiNascosti('I nostri lavori');
}

export default function LavoroIntero() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const montata = usePaginaMontata();
  const indietro = () => tornaIndietro('/lavori');
  return (
    <>
      <TitoloPagina titolo="I nostri lavori" />
      {montata ? (
        <DettaglioLavoro
          id={parametroUuid(id)}
          onIndietro={indietro}
          onPrenota={(barbiere) => router.navigate(rottaPrenotaCon(barbiere))}
        />
      ) : (
        <DettaglioLavoroSkeleton onIndietro={indietro} />
      )}
    </>
  );
}

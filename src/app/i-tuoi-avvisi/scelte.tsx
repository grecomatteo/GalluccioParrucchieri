// Quali avvisi del salone ricevere, dall'elenco degli avvisi.
import { ElencoAvvisiSkeleton } from '@/components/miei-avvisi/elenco';
import { SceltaMieiAvvisi } from '@/components/miei-avvisi/scelte';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ScelteAvvisi() {
  const indietro = () => tornaIndietro('/i-tuoi-avvisi');
  return (
    <>
      <TitoloPagina titolo="Cosa ricevi" />
      <RichiedeAccesso scheda="avvisi" attesa={<ElencoAvvisiSkeleton onIndietro={indietro} />}>
        <SceltaMieiAvvisi onIndietro={indietro} />
      </RichiedeAccesso>
    </>
  );
}

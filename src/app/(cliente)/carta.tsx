import { TitoloPagina } from '@/components/titolo-pagina';
import { AttesaProssimaVersione, ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { metadatiPrivati } from '@/lib/salone/sito';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

export default function Carta() {
  return (
    <>
      <TitoloPagina titolo="Carta fedeltà" />
      <RichiedeAccesso scheda="carta" attesa={<AttesaProssimaVersione />}>
        <ProssimaVersione scheda="Carta" descrizione="Qui troverai la tua carta fedeltà." />
      </RichiedeAccesso>
    </>
  );
}

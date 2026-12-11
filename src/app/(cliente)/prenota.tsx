import { AttesaProssimaVersione, ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { metadatiPrivati } from '@/lib/salone/sito';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

export default function Prenota() {
  return (
    <RichiedeAccesso scheda="prenota" attesa={<AttesaProssimaVersione />}>
      <ProssimaVersione
        scheda="Prenota"
        descrizione="Qui sceglierai servizio, barbiere e orario."
      />
    </RichiedeAccesso>
  );
}

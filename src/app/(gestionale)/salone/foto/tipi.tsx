// Tipi di taglio (tappa 5): le voci con cui i clienti filtrano le foto dei lavori. Solo il
// proprietario. Il contenuto è in src/components/contenuti/elenco-categorie.tsx, lo stesso dei reparti.
import { ElencoCategorie } from '@/components/contenuti/elenco-categorie';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function TipiDiTaglio() {
  return (
    <>
      <TitoloPagina titolo="Tipi di taglio" />
      <SoloProprietario>
        <ElencoCategorie ambito="lavori" />
      </SoloProprietario>
    </>
  );
}

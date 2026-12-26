// I reparti della vetrina: la stessa schermata dei tipi di taglio. Solo il proprietario.
import { ElencoCategorie } from '@/components/contenuti/elenco-categorie';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Reparti() {
  return (
    <>
      <TitoloPagina titolo="Reparti" />
      <SoloProprietario>
        <ElencoCategorie ambito="vetrina" />
      </SoloProprietario>
    </>
  );
}

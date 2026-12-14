// Un barbiere nuovo. Solo il proprietario.
import { ModuloBarbiere } from '@/components/salone/modulo-barbiere';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoBarbiere() {
  return (
    <>
      <TitoloPagina titolo="Nuovo barbiere" />
      <SoloProprietario>
        <ModuloBarbiere id={null} />
      </SoloProprietario>
    </>
  );
}

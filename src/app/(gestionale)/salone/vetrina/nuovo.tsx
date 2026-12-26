// Un prodotto nuovo in vetrina. Solo il proprietario.
import { ModuloProdotto } from '@/components/contenuti/modulo-prodotto';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoProdotto() {
  return (
    <>
      <TitoloPagina titolo="Nuovo prodotto" />
      <SoloProprietario>
        <ModuloProdotto id={null} />
      </SoloProprietario>
    </>
  );
}

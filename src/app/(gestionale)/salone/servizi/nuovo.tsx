// Un servizio nuovo (schermata 37). Solo il proprietario.
import { ModuloServizio } from '@/components/salone/modulo-servizio';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoServizio() {
  return (
    <>
      <TitoloPagina titolo="Nuovo servizio" />
      <SoloProprietario>
        <ModuloServizio id={null} />
      </SoloProprietario>
    </>
  );
}

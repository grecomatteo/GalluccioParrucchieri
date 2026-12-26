// Una foto nuova da pubblicare. Solo il proprietario.
import { ModuloLavoro } from '@/components/contenuti/modulo-lavoro';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovaFoto() {
  return (
    <>
      <TitoloPagina titolo="Nuova foto" />
      <SoloProprietario>
        <ModuloLavoro id={null} />
      </SoloProprietario>
    </>
  );
}

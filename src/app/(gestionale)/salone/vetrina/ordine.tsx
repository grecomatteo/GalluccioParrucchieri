// L'ordine dei prodotti in vetrina. Solo il proprietario.
import { OrdineProdotti } from '@/components/contenuti/ordine-prodotti';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function OrdineDellaVetrina() {
  return (
    <>
      <TitoloPagina titolo="Ordine della vetrina" />
      <SoloProprietario>
        <OrdineProdotti />
      </SoloProprietario>
    </>
  );
}

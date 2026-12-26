// Un avviso nuovo, scritto dal proprietario.
import { SchermataAvvisoScritto } from '@/components/avvisi/scritto';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoAvviso() {
  return (
    <>
      <TitoloPagina titolo="Nuovo avviso" />
      <SchermataAvvisoScritto id={null} />
    </>
  );
}

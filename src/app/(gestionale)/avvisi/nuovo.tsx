// Un avviso nuovo, scritto dal proprietario; `da`: il testo di uno annullato o mai partito.
import { useLocalSearchParams } from 'expo-router';

import { SchermataAvvisoScritto } from '@/components/avvisi/scritto';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NuovoAvviso() {
  const { da } = useLocalSearchParams<{ da?: string }>();
  return (
    <>
      <TitoloPagina titolo="Nuovo avviso" />
      <SchermataAvvisoScritto id={null} da={typeof da === 'string' ? da : undefined} />
    </>
  );
}

// Un avviso scritto a mano: da cambiare finché non parte, poi il riepilogo.
import { useLocalSearchParams } from 'expo-router';

import { SchermataAvvisoScritto } from '@/components/avvisi/scritto';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function AvvisoScritto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Avviso" />
      <SchermataAvvisoScritto id={typeof id === 'string' ? id : ''} />
    </>
  );
}

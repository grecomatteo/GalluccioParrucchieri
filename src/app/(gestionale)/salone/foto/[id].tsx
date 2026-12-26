// Una foto già pubblicata: tipo di taglio, barbiere, permesso, visibile, togli. Solo il proprietario. Un
// id che non c'è mostra "Foto non trovata".
import { useLocalSearchParams } from 'expo-router';

import { ModuloLavoro } from '@/components/contenuti/modulo-lavoro';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function FotoDelLavoro() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Foto" />
      <SoloProprietario>
        <ModuloLavoro id={typeof id === 'string' ? id : ''} />
      </SoloProprietario>
    </>
  );
}

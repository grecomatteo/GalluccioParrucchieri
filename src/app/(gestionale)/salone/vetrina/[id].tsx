// Un prodotto già in vetrina: si cambia tutto, anche la foto. Solo il proprietario. Un id che non c'è
// mostra "Prodotto non trovato".
import { useLocalSearchParams } from 'expo-router';

import { ModuloProdotto } from '@/components/contenuti/modulo-prodotto';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ProdottoInVetrina() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Prodotto" />
      <SoloProprietario>
        <ModuloProdotto id={typeof id === 'string' ? id : ''} />
      </SoloProprietario>
    </>
  );
}

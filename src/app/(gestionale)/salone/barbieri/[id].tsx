// Un barbiere da cambiare: nome, foto, servizi che fa, attivo. Solo il proprietario. Un id che non
// c'è (cancellato da Studio, indirizzo scritto a mano) mostra "Barbiere non trovato".
import { useLocalSearchParams } from 'expo-router';

import { ModuloBarbiere } from '@/components/salone/modulo-barbiere';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function BarbiereDelSalone() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Barbiere" />
      <SoloProprietario>
        <ModuloBarbiere id={typeof id === 'string' ? id : ''} />
      </SoloProprietario>
    </>
  );
}

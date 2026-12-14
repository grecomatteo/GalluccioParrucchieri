// Un servizio da cambiare (schermata 37). Solo il proprietario. Un id che non c'è (cancellato da
// un altro dispositivo, indirizzo scritto a mano) mostra "Servizio non trovato".
import { useLocalSearchParams } from 'expo-router';

import { ModuloServizio } from '@/components/salone/modulo-servizio';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ServizioDelSalone() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Servizio" />
      <SoloProprietario>
        <ModuloServizio id={typeof id === 'string' ? id : ''} />
      </SoloProprietario>
    </>
  );
}

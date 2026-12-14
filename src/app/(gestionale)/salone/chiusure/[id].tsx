// Riepilogo di una chiusura (schermata 42): chi è stato avvisato, chi è da chiamare, riapertura.
// Solo il proprietario. Un id che non c'è (già riaperta) mostra "Chiusura non trovata".
import { useLocalSearchParams } from 'expo-router';

import { RiepilogoChiusura } from '@/components/salone/riepilogo-chiusura';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Chiusura() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Chiusura" />
      <SoloProprietario>
        <RiepilogoChiusura id={typeof id === 'string' ? id : ''} />
      </SoloProprietario>
    </>
  );
}

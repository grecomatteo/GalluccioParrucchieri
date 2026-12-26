// Un avviso pronto da cambiare (schermata 34). Un tipo che non c'è (indirizzo scritto a mano) mostra
// "Avviso non trovato".
import { useLocalSearchParams } from 'expo-router';

import { ModuloAvvisoPronto } from '@/components/avvisi/modulo-pronto';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function AvvisoPronto() {
  const { tipo } = useLocalSearchParams<{ tipo: string }>();
  return (
    <>
      <TitoloPagina titolo="Avviso" />
      <ModuloAvvisoPronto tipo={typeof tipo === 'string' ? tipo : ''} />
    </>
  );
}

// Avvisi ai clienti (schermata 33, specifica della tappa 5): gli avvisi pronti e quelli scritti a mano. Il
// contenuto è in src/components/avvisi/elenco.tsx.
import { ElencoAvvisi } from '@/components/avvisi/elenco';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Avvisi() {
  return (
    <>
      <TitoloPagina titolo="Avvisi" />
      <ElencoAvvisi />
    </>
  );
}

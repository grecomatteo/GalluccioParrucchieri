// Home provvisoria: il nome del salone finché non arriva la Home vera (tappa 1, PR 12).
import { Titolo } from '@/components/testo';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';

export default function Home() {
  return (
    <ColonnaCliente centrata>
      <Titolo livello="m">Galluccio Parrucchieri</Titolo>
    </ColonnaCliente>
  );
}

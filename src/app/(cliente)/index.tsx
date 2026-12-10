// Home provvisoria: il nome del salone finché non arriva la Home vera (tappa 1, PR 12).
// Su schermo largo il nome è già nella barra in alto, al posto dell'intestazione della Home.
import { Titolo } from '@/components/testo';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';

export default function Home() {
  const inAlto = useMenuInAlto();
  return (
    <ColonnaCliente centrata>
      {inAlto ? null : <Titolo livello="m">Galluccio Parrucchieri</Titolo>}
    </ColonnaCliente>
  );
}

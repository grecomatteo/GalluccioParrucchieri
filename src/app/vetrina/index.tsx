// La vetrina: pagina pubblica, anche per i motori di ricerca.
import { TitoloPagina } from '@/components/titolo-pagina';
import { Vetrina } from '@/components/vetrina/vetrina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { metadatiPagina } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPagina(
    '/vetrina',
    'In vetrina',
    'I prodotti per capelli e barba che usiamo e vendiamo in salone, con i prezzi.',
  );
}

export default function PaginaVetrina() {
  return (
    <>
      <TitoloPagina titolo="In vetrina" />
      <Vetrina onIndietro={() => tornaIndietro('/')} />
    </>
  );
}

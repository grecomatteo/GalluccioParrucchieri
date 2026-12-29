// Il codice di accesso (T6-12), per tutto lo staff: i telefoni che danno il codice. Se ne aggiunge un
// secondo, che salva quando si perde il primo; l'unico non si toglie, si cambia aggiungendo prima
// quello nuovo.
import { CodiceDiAccesso } from '@/components/secondo-fattore/telefoni';
import { TitoloPagina } from '@/components/titolo-pagina';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function PaginaCodice() {
  return (
    <>
      <TitoloPagina titolo="Codice di accesso" />
      <ColonnaGestionale testID="codice-di-accesso">
        <CodiceDiAccesso />
      </ColonnaGestionale>
    </>
  );
}

// Agenda del salone: il giorno con una colonna per barbiere, la settimana e l'elenco arrivano con
// le PR 11 – 13 della tappa 3. Fino ad allora la scheda c'è, così il menu e la barra laterale
// portano già qui. Il giorno scelto nel mini calendario arriva come `?giorno=AAAA-MM-GG`.
import { TitoloPagina } from '@/components/titolo-pagina';
import { ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Agenda() {
  return (
    <>
      <TitoloPagina titolo="Agenda" />
      <ProssimaVersione
        gestionale
        scheda="Agenda"
        descrizione="Qui vedrai gli appuntamenti di tutti i barbieri, giorno per giorno."
      />
    </>
  );
}

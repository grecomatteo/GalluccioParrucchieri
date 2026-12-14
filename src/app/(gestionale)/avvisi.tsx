// Avvisi ai clienti: arrivano con la tappa 5, con il tetto mensile e il consenso. Li manda solo il
// proprietario: un barbiere che apre l'indirizzo va all'agenda.
import { Redirect } from 'expo-router';

import { TitoloPagina } from '@/components/titolo-pagina';
import { ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { useRuolo } from '@/lib/ruolo';
import { inizioGestionale } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Avvisi() {
  const ruolo = useRuolo();
  if (ruolo.stato === 'staff' && !ruolo.ruolo.proprietario) {
    return <Redirect href={inizioGestionale} />;
  }
  return (
    <>
      <TitoloPagina titolo="Avvisi" />
      <ProssimaVersione
        gestionale
        scheda="Avvisi"
        descrizione="Qui potrai mandare un avviso ai clienti che lo vogliono ricevere."
      />
    </>
  );
}

// Clienti del salone: elenco con i filtri e scheda cliente arrivano con la tappa 4 (fedeltà, F1-16).
import { TitoloPagina } from '@/components/titolo-pagina';
import { ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Clienti() {
  return (
    <>
      <TitoloPagina titolo="Clienti" />
      <ProssimaVersione
        gestionale
        scheda="Clienti"
        descrizione="Qui troverai i clienti del salone, con la loro scheda e i tagli fatti."
      />
    </>
  );
}

// Vetrina (tappa 5): la griglia di tutti i prodotti, solo per il proprietario. Il contenuto è in
// src/components/contenuti/elenco-prodotti.tsx.
import { ElencoProdotti } from '@/components/contenuti/elenco-prodotti';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function VetrinaDelSalone() {
  return (
    <>
      <TitoloPagina titolo="Vetrina" />
      <SoloProprietario>
        <ElencoProdotti />
      </SoloProprietario>
    </>
  );
}

// Barbieri (PR 20b, specifica della tappa 3): l'elenco riordinabile con foto e servizi. Solo il
// proprietario. Il contenuto è in src/components/salone/elenco-barbieri.tsx.
import { ElencoBarbieri } from '@/components/salone/elenco-barbieri';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function BarbieriSalone() {
  return (
    <>
      <TitoloPagina titolo="Barbieri" />
      <SoloProprietario>
        <ElencoBarbieri />
      </SoloProprietario>
    </>
  );
}

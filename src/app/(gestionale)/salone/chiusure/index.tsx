// Chiusure e assenze (specifica della tappa 3, "Chiusure e assenze"): il proprietario e i barbieri
// (in sola lettura, senza motivi né conteggi). Il contenuto è in src/components/salone/chiusure.tsx.
import { ElencoChiusure } from '@/components/salone/chiusure';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Chiusure() {
  return (
    <>
      <TitoloPagina titolo="Chiusure" />
      <ElencoChiusure />
    </>
  );
}

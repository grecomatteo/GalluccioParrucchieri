// Chiusure e assenze: il proprietario le vede tutte con i motivi e ne aggiunge; il barbiere le vede
// in sola lettura, senza motivi. Il contenuto è in src/components/salone/elenco-chiusure.tsx.
import { ElencoChiusure } from '@/components/salone/elenco-chiusure';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Chiusure() {
  return (
    <>
      <TitoloPagina titolo="Chiusure e assenze" />
      <ElencoChiusure />
    </>
  );
}

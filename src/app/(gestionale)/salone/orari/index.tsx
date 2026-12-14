// Orari, chiusure e assenze (schermata 38, specifica della tappa 3): il proprietario e i barbieri
// (in sola lettura). Il contenuto è in src/components/salone/orari.tsx.
import { OrariSalone } from '@/components/salone/orari';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function Orari() {
  return (
    <>
      <TitoloPagina titolo="Orari" />
      <OrariSalone />
    </>
  );
}

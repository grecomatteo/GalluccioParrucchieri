// Foto dei lavori (tappa 5): la griglia di tutte le foto, solo per il proprietario. Il contenuto è in
// src/components/contenuti/elenco-lavori.tsx.
import { ElencoLavori } from '@/components/contenuti/elenco-lavori';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function FotoDeiLavori() {
  return (
    <>
      <TitoloPagina titolo="Foto dei lavori" />
      <SoloProprietario>
        <ElencoLavori />
      </SoloProprietario>
    </>
  );
}

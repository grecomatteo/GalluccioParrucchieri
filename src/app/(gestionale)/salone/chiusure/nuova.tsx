// Nuova chiusura o assenza (schermata 41). `?barbiere=<id>|salone`, `?dal=` e `?al=` (AAAA-MM-GG)
// la precompilano. Solo il proprietario. Il contenuto è in src/components/salone/modulo-chiusura.tsx.
import { useLocalSearchParams } from 'expo-router';

import { ModuloChiusura } from '@/components/salone/modulo-chiusura';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

const parametro = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

export default function NuovaChiusura() {
  const { barbiere, dal, al } = useLocalSearchParams<{
    barbiere?: string;
    dal?: string;
    al?: string;
  }>();
  return (
    <>
      <TitoloPagina titolo="Nuova chiusura" />
      <SoloProprietario>
        <ModuloChiusura barbiere={parametro(barbiere)} dal={parametro(dal)} al={parametro(al)} />
      </SoloProprietario>
    </>
  );
}

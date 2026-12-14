// Nuova chiusura o assenza (schermata 41). Solo il proprietario. `?barbiere=<id>&dal=&al=`
// (AAAA-MM-GG) la apre già compilata. Il contenuto è in src/components/salone/nuova-chiusura.tsx.
import { useLocalSearchParams } from 'expo-router';

import { NuovaChiusura } from '@/components/salone/nuova-chiusura';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

function testo(v: unknown): string | undefined {
  return typeof v === 'string' && v ? v : undefined;
}

export default function NuovaChiusuraPagina() {
  const p = useLocalSearchParams<{ barbiere?: string; dal?: string; al?: string }>();
  return (
    <>
      <TitoloPagina titolo="Nuova chiusura" />
      <SoloProprietario>
        <NuovaChiusura barbiere={testo(p.barbiere)} dal={testo(p.dal)} al={testo(p.al)} />
      </SoloProprietario>
    </>
  );
}

// Cambia l'orario base del salone o di un barbiere (schermata 38, "Cambia"): `?chi=salone` o
// `?chi=<id del barbiere>`. Solo il proprietario. Il contenuto è in
// src/components/salone/modulo-settimana.tsx.
import { useLocalSearchParams } from 'expo-router';

import { ModuloSettimana } from '@/components/salone/modulo-settimana';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function OrarioSettimana() {
  const { chi } = useLocalSearchParams<{ chi?: string }>();
  return (
    <>
      <TitoloPagina titolo="Cambia l’orario" />
      <SoloProprietario>
        <ModuloSettimana parametro={typeof chi === 'string' ? chi : undefined} />
      </SoloProprietario>
    </>
  );
}

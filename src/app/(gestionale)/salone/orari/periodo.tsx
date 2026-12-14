// Un periodo di orario (dalla schermata 38): `?id=<periodo>` per cambiarlo, `?chi=salone|<id>` per
// uno nuovo. Solo il proprietario. Il contenuto è in src/components/salone/modulo-periodo.tsx.
import { useLocalSearchParams } from 'expo-router';

import { ModuloPeriodo } from '@/components/salone/modulo-periodo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function PeriodoOrario() {
  const { id, chi } = useLocalSearchParams<{ id?: string; chi?: string }>();
  return (
    <>
      <TitoloPagina titolo="Periodo" />
      <SoloProprietario>
        <ModuloPeriodo
          id={typeof id === 'string' && id ? id : undefined}
          chi={typeof chi === 'string' ? chi : undefined}
        />
      </SoloProprietario>
    </>
  );
}

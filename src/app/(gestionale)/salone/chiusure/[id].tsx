// Chi è stato avvisato di una chiusura (schermata 42). Solo il proprietario. Una chiusura che non
// c'è più (riaperta da un altro dispositivo) mostra "Chiusura non trovata". Il contenuto è in
// src/components/salone/riepilogo-chiusura.tsx.
import { useLocalSearchParams } from 'expo-router';

import { RiepilogoDellaChiusura } from '@/components/salone/riepilogo-chiusura';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function RiepilogoChiusuraPagina() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <TitoloPagina titolo="Chiusura" />
      <SoloProprietario>
        <RiepilogoDellaChiusura id={typeof id === 'string' ? id : ''} />
      </SoloProprietario>
    </>
  );
}

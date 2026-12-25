// Pezzi comuni alle sezioni della Home: il titolo di sezione e l'errore con "Riprova".
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Pulsante } from '@/components/pulsante';
import { Titolo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import { tema } from '@/theme';

export function Sezione({
  titolo,
  children,
  testID,
}: {
  titolo: string;
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={{ gap: tema.spazio.dentroUnGruppo }}>
      <Titolo livello="s">{titolo}</Titolo>
      {children}
    </View>
  );
}

/** Una sezione che non si carica lo dice e offre "Riprova"; le altre restano come sono. */
export function ErroreSezione({ onRiprova, testID }: { onRiprova: () => void; testID?: string }) {
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: tema.spazio.s,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.riga,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <TestoVivo colore="testoSecondario" style={{ flexShrink: 1 }}>
        Non riesco a caricare, riprova.
      </TestoVivo>
      <Pulsante titolo="Riprova" variante="secondario" onPress={onRiprova} />
    </View>
  );
}

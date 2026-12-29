// Pezzi comuni alle sezioni della Home: il titolo di sezione (con "Vedi tutti", se serve) e l'errore con "Riprova".
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Pulsante } from '@/components/pulsante';
import { Titolo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import { problemaDiRete } from '@/lib/accesso/errori';
import { clientDati } from '@/lib/dati/client';
import { tema } from '@/theme';

export function Sezione({
  titolo,
  azione,
  children,
  testID,
}: {
  titolo: string;
  /** "Vedi tutti", accanto al titolo; `etichetta` dice allo screen reader tutti cosa. */
  azione?: { titolo: string; etichetta: string; onPress: () => void; testID?: string };
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={{ gap: tema.spazio.dentroUnGruppo }}>
      {azione ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: tema.spazio.m,
          }}
        >
          <Titolo livello="s">{titolo}</Titolo>
          <AzioneTesto {...azione} style={{ paddingHorizontal: 0, maxWidth: '100%' }} />
        </View>
      ) : (
        <Titolo livello="s">{titolo}</Titolo>
      )}
      {children}
    </View>
  );
}

/**
 * Perché una lettura non riesce: senza rete lo si dice, così si guarda la connessione; se invece la
 * rete c'è, il problema è del server. Si guarda l'ultimo errore di ogni lettura della pagina.
 */
function motivoErrore(): string {
  const senzaRete = clientDati
    .getQueryCache()
    .getAll()
    .some((q) => q.isActive() && q.state.status === 'error' && problemaDiRete(q.state.error));
  return senzaRete ? 'Controlla la connessione.' : 'Il problema è nostro. Riprova tra poco.';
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
        {motivoErrore()}
      </TestoVivo>
      <Pulsante titolo="Riprova" variante="secondario" onPress={onRiprova} />
    </View>
  );
}

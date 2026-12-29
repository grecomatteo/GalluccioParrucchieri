// Pezzi comuni alle sezioni della Home: il titolo di sezione (con "Vedi tutti", se serve) e l'errore con "Riprova".
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Pulsante } from '@/components/pulsante';
import { SegnalaProblema } from '@/components/segnala';
import { Titolo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import { problemaDiRete } from '@/lib/accesso/errori';
import { clientDati } from '@/lib/dati/client';
import { codiceDi } from '@/lib/segnalazioni';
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
 * rete c'è, il problema è del server. Si guarda l'ultimo errore di ogni lettura della pagina, dal più
 * recente: sotto può esserci un'altra schermata, ancora attiva, con un errore suo.
 */
function erroriDellaPagina(): Error[] {
  return clientDati
    .getQueryCache()
    .getAll()
    .filter((q) => q.isActive() && q.state.status === 'error')
    .sort((a, b) => b.state.errorUpdatedAt - a.state.errorUpdatedAt)
    .map((q) => q.state.error as Error);
}

/** Una sezione che non si carica lo dice e offre "Riprova"; le altre restano come sono. */
export function ErroreSezione({ onRiprova, testID }: { onRiprova: () => void; testID?: string }) {
  const senzaRete = erroriDellaPagina().some(problemaDiRete);
  return (
    <View
      testID={testID}
      style={{
        flexDirection: senzaRete ? 'row' : 'column',
        flexWrap: senzaRete ? 'wrap' : 'nowrap',
        alignItems: senzaRete ? 'center' : 'stretch',
        justifyContent: 'space-between',
        gap: tema.spazio.s,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.riga,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <TestoVivo colore="testoSecondario" style={{ flexShrink: 1 }}>
        {senzaRete ? 'Controlla la connessione.' : 'Il problema è nostro. Riprova tra poco.'}
      </TestoVivo>
      {senzaRete ? (
        <Pulsante titolo="Riprova" variante="secondario" onPress={onRiprova} />
      ) : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: tema.spazio.m,
            rowGap: tema.spazio.xs,
          }}
        >
          <Pulsante titolo="Riprova" variante="secondario" onPress={onRiprova} />
          <View style={{ flexShrink: 1 }}>
            <SegnalaProblema codice={() => codiceDi(erroriDellaPagina()[0])} />
          </View>
        </View>
      )}
    </View>
  );
}

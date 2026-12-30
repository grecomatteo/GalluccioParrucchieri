// Una lettura che non riesce: lo dice al posto del contenuto e offre "Riprova". Senza rete lo si dice,
// altrimenti si può segnalare il problema. È l'unico errore di caricamento dell'app.
import { View } from 'react-native';

import { Card } from '@/components/card';
import { Pulsante } from '@/components/pulsante';
import { SegnalaProblema } from '@/components/segnala';
import { TestoVivo } from '@/components/testo/vivo';
import { problemaDiRete } from '@/lib/accesso/errori';
import { clientDati } from '@/lib/dati/client';
import { codiceDi } from '@/lib/segnalazioni';
import { tema } from '@/theme';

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
    <Card
      testID={testID}
      style={{
        flexDirection: senzaRete ? 'row' : 'column',
        flexWrap: senzaRete ? 'wrap' : 'nowrap',
        alignItems: senzaRete ? 'center' : 'stretch',
        justifyContent: 'space-between',
        gap: tema.spazio.s,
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
    </Card>
  );
}

// Schermata di riserva quando una schermata si rompe (un errore non gestito mentre si disegna, o sul
// sito un pezzo della pagina che non si scarica perché la rete è caduta). Senza, l'app resta bianca
// o nera senza via d'uscita. Va esportata come `ErrorBoundary` dal layout di base: lì i fornitori
// (sessione, dati, area sicura) non ci sono, quindi qui si usano solo componenti che non li chiedono.
// Il dettaglio tecnico non si mostra: resta nella console in sviluppo. "Segnala il problema" manda
// solo che una schermata si è rotta, quale e con che versione (src/lib/segnalazioni/).
import type { ErrorBoundaryProps } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { Intestazione } from '@/components/intestazione';
import { Pulsante } from '@/components/pulsante';
import { SegnalaProblema } from '@/components/segnala';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export function ErroreApp({ retry }: Pick<ErrorBoundaryProps, 'retry'>) {
  const [inCorso, setInCorso] = useState(false);
  // Sul sito, a rete spenta, la causa quasi sempre è un pezzo di pagina non scaricato: lo si dice
  // (prova della 0.2.0, P14). Il browser sa se è offline; sul telefono non si indovina.
  const senzaRete =
    Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false;

  async function riprova() {
    if (inCorso) return;
    setInCorso(true);
    // Sul sito un pezzo di pagina non scaricato non torna con un nuovo tentativo: si ricarica.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.reload();
      return;
    }
    try {
      await retry();
    } finally {
      setInCorso(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: tema.colori.sfondo }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: tema.spazio.margineSchermata,
      }}
    >
      <View
        testID="errore-app"
        style={{ width: '100%', maxWidth: tema.larghezza.lettura, gap: tema.spazio.l }}
      >
        <Intestazione
          titolo={senzaRete ? 'Sei senza connessione.' : 'Qualcosa si è inceppato.'}
          livello="l"
        />
        <Testo colore="testoSecondario" accessibilityLiveRegion="polite">
          Controlla la connessione e riprova. Se succede ancora, chiudi e riapri l’app.
        </Testo>
        <Pulsante titolo="Riprova" onPress={() => void riprova()} inCaricamento={inCorso} />
        {senzaRete ? null : <SegnalaProblema codice={() => 'schermata_rotta'} spiega />}
      </View>
    </ScrollView>
  );
}

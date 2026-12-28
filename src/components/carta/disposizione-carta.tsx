// Come stanno la carta e lo storico (DESIGN.md, "Carta"). Fino a 900 punti una colonna che scorre
// tutta insieme: la carta è la testata dell'elenco. Da 900 punti la carta a sinistra, che resta in
// vista, e l'elenco a destra che scorre da solo. L'elenco è virtualizzato: chi si taglia i capelli
// qui da anni ha centinaia di righe.
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  View,
  type ListRenderItem,
} from 'react-native';

import { useMargineInAlto } from '@/components/zona-sicura';
import type { Appuntamento } from '@/lib/appuntamenti';
import { larghezzaColonna } from '@/lib/navigazione/colonna-cliente';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tema, useFinestra, useLarghezza } from '@/theme';

/** Attorno alla carta, dentro la colonna di sinistra: lo spazio per la sua ombra. */
const ARIA = tema.spazio.xl;
const chiave = (a: Appuntamento) => a.id;

type Props = {
  /** Avvisi, sopra a tutto. */
  avviso?: ReactNode;
  /** Titolo, carta e frase. Riceve la larghezza della carta. */
  carta: (larghezza: number) => ReactNode;
  /** Il titolo dell'elenco; niente se la pagina ha un errore solo, che vale per tutto. */
  titoloElenco: ReactElement | undefined;
  /** Al posto della carta c'è la sagoma: niente da raggiungere con Tab. */
  inAttesa: boolean;
  tagli: Appuntamento[];
  riga: ListRenderItem<Appuntamento>;
  /** Al posto delle righe: sagome, errore o "nessun taglio". */
  senzaTagli: ReactElement | undefined;
  aggiorna?: { inCorso: boolean; onAggiorna: () => void };
};

export function DisposizioneCarta({
  avviso,
  carta,
  titoloElenco,
  inAttesa,
  tagli,
  riga,
  senzaTagli,
  aggiorna,
}: Props) {
  const inAlto = useMargineInAlto();
  const inFondo = useSpazioSottoIlMenu();
  const fascia = useLarghezza();
  const larga = fascia === 'larga';
  const finestra = useFinestra().larghezza ?? tema.cartaFedelta.larghezza;
  // La prima volta si stima dalla finestra; poi vale la misura vera (barra di scorrimento, tacca).
  const [misurata, setMisurata] = useState<number | null>(null);
  const spazio = misurata ?? finestra - tema.spazio.margineSchermata * 2;
  const larghezza = larga
    ? tema.cartaFedelta.larga.larghezza
    : Math.max(1, Math.min(tema.cartaFedelta.larga.larghezza, spazio));

  // Una zona che scorre senza niente da raggiungere con Tab sul sito resterebbe ferma per chi usa la
  // tastiera: allora si raggiunge lei, e si scorre con le frecce (WCAG 2.1.1).
  const raggiungibile = (vuota: boolean) =>
    Platform.OS === 'web' && vuota ? (0 as const) : undefined;

  const elenco = {
    data: tagli,
    keyExtractor: chiave,
    renderItem: riga,
    ListEmptyComponent: senzaTagli,
    refreshControl: aggiorna ? (
      <RefreshControl
        refreshing={aggiorna.inCorso}
        onRefresh={aggiorna.onAggiorna}
        tintColor={tema.colori.oro}
        colors={[tema.colori.suOro]}
        progressBackgroundColor={tema.colori.oro}
      />
    ) : undefined,
    testID: 'carta-elenco',
    tabIndex: raggiungibile(tagli.length === 0 && (larga || inAttesa)),
  };

  if (larga) {
    return (
      <View style={{ flex: 1, alignItems: 'center', backgroundColor: tema.colori.sfondo }}>
        <View
          style={{
            flex: 1,
            width: '100%',
            maxWidth: tema.larghezza.contenuto + tema.spazio.xxl * 2,
            flexDirection: 'row',
            gap: tema.spazio.xl,
            paddingHorizontal: tema.spazio.xxl,
          }}
        >
          <ScrollView
            tabIndex={raggiungibile(inAttesa)}
            style={{ flexGrow: 0, flexShrink: 0, width: larghezza + ARIA * 2, marginLeft: -ARIA }}
            contentContainerStyle={{
              gap: tema.spazio.traGruppi,
              paddingHorizontal: ARIA,
              paddingTop: tema.spazio.xxl,
              paddingBottom: inFondo,
            }}
          >
            {avviso}
            {carta(larghezza)}
          </ScrollView>
          <FlatList
            {...elenco}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: tema.spazio.xxl, paddingBottom: inFondo }}
            ListHeaderComponent={titoloElenco}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: inAlto }}>
      <FlatList
        {...elenco}
        style={{ flex: 1 }}
        contentContainerStyle={{
          width: '100%',
          maxWidth: larghezzaColonna(fascia, 'contenuto'),
          alignSelf: 'center',
          paddingTop: tema.spazio.m,
          paddingBottom: inFondo,
          paddingHorizontal: tema.spazio.margineSchermata,
        }}
        ListHeaderComponent={
          <View
            onLayout={(e) => setMisurata(e.nativeEvent.layout.width)}
            style={{ gap: tema.spazio.traGruppi }}
          >
            {avviso}
            {carta(larghezza)}
            {titoloElenco}
          </View>
        }
      />
    </View>
  );
}

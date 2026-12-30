// L'elenco a griglia di foto dei lavori e della vetrina: "Aggiungi" per prima, poi le tessere, con lo
// skeleton mentre arrivano, l'errore con "Riprova" e le pagine dopo scorrendo. È virtualizzato.
import { useCallback, useMemo, type ReactElement, type ReactNode } from 'react';
import { FlatList, Platform, View, type ListRenderItemInfo } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/errore-sezione';
import type { NomeIcona } from '@/components/icona';
import { GruppoSkeleton } from '@/components/skeleton';
import { useMargineInAlto, useSpazioInCima } from '@/components/zona-sicura';
import { testoSenzaReteContenuti, useSoloLettura } from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tema } from '@/theme';

import { GrigliaSkeleton, TesseraAggiungi, useGriglia } from './griglia';

const aggiungi = Symbol('aggiungi');

export type PropsElencoAGriglia<T> = {
  /** `undefined` finché non sono arrivate. */
  voci: readonly T[] | undefined;
  /** Deve restare la stessa tra un disegno e l'altro (`useCallback`), o si ridisegna tutto. */
  disegna: (voce: T, lato: number) => ReactElement;
  /** La prima tessera; anche questa sempre la stessa. */
  prima: { icona: NomeIcona; etichetta: string; onPress: () => void };
  /** Titolo, spiegazione e azioni. */
  testata: ReactNode;
  /** Per lo screen reader: "Caricamento delle foto". */
  attesa: string;
  inErrore: boolean;
  onRiprova: () => void;
  /** Le pagine dopo, se l'elenco ne ha. */
  altre?: { carica: () => void; inCorso: boolean; inErrore: boolean };
  /** `elenco-<nome>`, `attesa-<nome>`, `errore-<nome>`. */
  nome: string;
};

export function ElencoAGriglia<T extends { id: string }>({
  voci,
  disegna,
  prima,
  testata,
  attesa,
  inErrore,
  onRiprova,
  altre,
  nome,
}: PropsElencoAGriglia<T>) {
  const soloLettura = useSoloLettura();
  const inAlto = useMargineInAlto();
  const inCima = useSpazioInCima();
  const spazioSotto = useSpazioSottoIlMenu();
  const { colonne, lato, misura } = useGriglia();
  const righe = useMemo(() => (voci ? [aggiungi, ...voci] : []), [voci]);
  const tessera = useCallback(
    ({ item }: ListRenderItemInfo<T | symbol>) =>
      typeof item === 'symbol' ? <TesseraAggiungi lato={lato} {...prima} /> : disegna(item, lato),
    [lato, prima, disegna],
  );

  return (
    <View
      onLayout={misura}
      style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: inAlto }}
    >
      <FlatList
        // Il numero di colonne non si cambia a lista montata (rotazione, finestra allargata).
        key={colonne}
        testID={`elenco-${nome}`}
        data={righe}
        numColumns={colonne}
        // Durante il caricamento non c'è niente da toccare: sul sito la zona che scorre si raggiunge
        // comunque con Tab (WCAG 2.1.1).
        tabIndex={Platform.OS === 'web' && !voci ? 0 : undefined}
        keyExtractor={(v) => (typeof v === 'symbol' ? 'aggiungi' : v.id)}
        renderItem={tessera}
        initialNumToRender={6}
        windowSize={7}
        onEndReached={altre?.carica}
        onEndReachedThreshold={1}
        // Con una colonna sola `FlatList` non lo accetta.
        columnWrapperStyle={colonne > 1 ? { gap: tema.spazio.xs } : undefined}
        contentContainerStyle={{
          width: '100%',
          maxWidth: tema.larghezza.letturaConMargini,
          alignSelf: 'center',
          paddingHorizontal: tema.spazio.margineSchermata,
          paddingTop: inCima,
          paddingBottom: spazioSotto + tema.spazio.l,
          gap: tema.spazio.xs,
        }}
        ListHeaderComponent={
          <View style={{ gap: tema.spazio.m, paddingBottom: tema.spazio.s }}>
            <View style={{ gap: tema.spazio.xs }}>{testata}</View>
            {soloLettura ? (
              <AvvisoInLinea tipo="informazione">{testoSenzaReteContenuti}</AvvisoInLinea>
            ) : null}
            {inErrore && voci ? (
              <ErroreSezione onRiprova={onRiprova} testID={`${nome}-vecchi`} />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          inErrore ? (
            <ErroreSezione onRiprova={onRiprova} testID={`errore-${nome}`} />
          ) : (
            <GruppoSkeleton etichetta={attesa}>
              <View testID={`attesa-${nome}`}>
                <GrigliaSkeleton lato={lato} quante={colonne * 3} />
              </View>
            </GruppoSkeleton>
          )
        }
        ListFooterComponent={
          altre?.inErrore ? (
            <ErroreSezione onRiprova={altre.carica} testID={`errore-altri-${nome}`} />
          ) : altre?.inCorso ? (
            <GruppoSkeleton etichetta={attesa}>
              <GrigliaSkeleton lato={lato} quante={colonne} />
            </GruppoSkeleton>
          ) : undefined
        }
      />
    </View>
  );
}

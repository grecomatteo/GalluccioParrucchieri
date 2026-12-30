// Una scelta sola tra poche voci corte, in pillole: il barbiere nell'agenda, il filtro di un elenco,
// il reparto di un prodotto. Sul telefono la fila scorre di lato fino ai bordi e porta in vista la
// voce scelta; dove c'è posto, e sempre con `aCapo`, va su più righe.
import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { GruppoScelte } from '@/components/gruppo-scelte';
import { tema, useLarghezza } from '@/theme';

import { Pillola } from './index';

export type VoceFila<Id extends string | null> = { id: Id; nome: string };

export type PropsFilaPillole<Id extends string | null> = {
  /** Per lo screen reader: "Barbiere", "Tipo di taglio". */
  nome: string;
  voci: readonly VoceFila<Id>[];
  /** L'id scelto; `undefined` finché non si è scelto niente. */
  scelta: Id | undefined;
  onScegli: (id: Id) => void;
  /** Nei moduli: le voci si vedono tutte, anche sul telefono. */
  aCapo?: boolean;
  disattivata?: boolean;
  /** Ogni pillola ha `<testID>-<id>`; la voce senza id `<testID>-nessuna`. */
  testID: string;
};

/** Dove sta una pillola nella fila. */
type Posto = { x: number; larghezza: number };

export function FilaPillole<Id extends string | null>({
  nome,
  voci,
  scelta,
  onScegli,
  aCapo = false,
  disattivata,
  testID,
}: PropsFilaPillole<Id>) {
  const compatta = useLarghezza() === 'compatta';
  const pillole = voci.map((v) => ({
    id: v.id,
    pillola: (
      <Pillola
        key={v.id ?? 'nessuna'}
        titolo={v.nome}
        selezionata={v.id === scelta}
        onPress={() => onScegli(v.id)}
        disattivata={disattivata}
        testID={`${testID}-${v.id ?? 'nessuna'}`}
      />
    ),
  }));
  return (
    <GruppoScelte nome={nome} testID={testID}>
      {compatta && !aCapo ? (
        <Scorre pillole={pillole} scelta={scelta} testID={testID} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
          {pillole.map((p) => p.pillola)}
        </View>
      )}
    </GruppoScelte>
  );
}

function Scorre({
  pillole,
  scelta,
  testID,
}: {
  pillole: { id: string | null; pillola: React.ReactElement }[];
  scelta: string | null | undefined;
  testID: string;
}) {
  // Quella scelta si porta in vista (0.3.0-P32): con molte voci l'ultima resta fuori dallo schermo e
  // sembra che niente sia scelto. Se si vede già, la fila sta ferma.
  const riduciMovimento = useReducedMotion();
  const fila = useRef<ComponentRef<typeof ScrollView>>(null);
  const misure = useRef({ larghezza: 0, scorsa: 0, voci: new Map<string | null, Posto>() });
  const giaMostrata = useRef(false);
  const mostraScelta = useCallback(() => {
    const { larghezza, scorsa, voci } = misure.current;
    const posto = scelta === undefined ? undefined : voci.get(scelta);
    if (!posto || larghezza === 0) return;
    const animated = giaMostrata.current && !riduciMovimento;
    giaMostrata.current = true;
    if (posto.x >= scorsa && posto.x + posto.larghezza <= scorsa + larghezza) return;
    const x = Math.max(0, posto.x - (larghezza - posto.larghezza) / 2);
    fila.current?.scrollTo({ x, animated });
  }, [scelta, riduciMovimento]);
  useEffect(mostraScelta, [mostraScelta]);

  const margine = tema.spazio.margineSchermata;
  return (
    <ScrollView
      ref={fila}
      testID={`${testID}-scorre`}
      onLayout={(e) => {
        misure.current.larghezza = e.nativeEvent.layout.width;
        mostraScelta();
      }}
      onScroll={(e) => {
        misure.current.scorsa = e.nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={64}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -margine }}
      contentContainerStyle={{ paddingHorizontal: margine, gap: tema.spazio.xs }}
    >
      {pillole.map(({ id, pillola }) => (
        <View
          key={id ?? 'nessuna'}
          testID={`${testID}-posto-${id ?? 'nessuna'}`}
          onLayout={(e) => {
            const { x, width } = e.nativeEvent.layout;
            misure.current.voci.set(id, { x, larghezza: width });
            if (id === scelta) mostraScelta();
          }}
        >
          {pillola}
        </View>
      ))}
    </ScrollView>
  );
}

/** Il filtro di una griglia di foto: davanti c'è la voce che lo toglie ("Tutti"). */
export function FiltroPillole({
  tutti,
  voci,
  scelta,
  ...props
}: Omit<PropsFilaPillole<string | null>, 'voci' | 'scelta' | 'aCapo' | 'disattivata'> & {
  tutti: string;
  voci: readonly VoceFila<string>[];
  scelta: string | null;
}) {
  // Con una voce sola non c'è niente da filtrare; se è già scelta però si deve poter togliere.
  if (voci.length < 2 && scelta === null) return null;
  return <FilaPillole {...props} voci={[{ id: null, nome: tutti }, ...voci]} scelta={scelta} />;
}

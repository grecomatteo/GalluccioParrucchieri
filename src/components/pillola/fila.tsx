// I filtri di una griglia di foto (tipo di taglio, barbiere, reparto): una fila di pillole con una
// sola scelta, "Tutti" compreso. Sul telefono scorre di lato fino ai bordi; dove c'è posto va a capo.
import { ScrollView, View } from 'react-native';

import { GruppoScelte } from '@/components/gruppo-scelte';
import { tema, useLarghezza } from '@/theme';

import { Pillola } from './index';

export type PropsFilaPillole = {
  /** Per lo screen reader: "Tipo di taglio". */
  nome: string;
  /** La voce che toglie il filtro: "Tutti". */
  tutti: string;
  voci: readonly { id: string; nome: string }[];
  scelta: string | null;
  onScegli: (id: string | null) => void;
  testID: string;
};

export function FilaPillole({ nome, tutti, voci, scelta, onScegli, testID }: PropsFilaPillole) {
  const compatta = useLarghezza() === 'compatta';
  // Con una voce sola non c'è niente da filtrare; se è già scelta però si deve poter togliere.
  if (voci.length < 2 && scelta === null) return null;
  const pillole = [{ id: null, nome: tutti }, ...voci].map((v) => (
    <Pillola
      key={v.id ?? 'tutti'}
      titolo={v.nome}
      selezionata={v.id === scelta}
      onPress={() => onScegli(v.id)}
      testID={`${testID}-${v.id ?? 'tutti'}`}
    />
  ));
  const margine = tema.spazio.margineSchermata;
  return (
    <GruppoScelte nome={nome} testID={testID}>
      {compatta ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -margine }}
          contentContainerStyle={{ paddingHorizontal: margine, gap: tema.spazio.xs }}
        >
          {pillole}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
          {pillole}
        </View>
      )}
    </GruppoScelte>
  );
}

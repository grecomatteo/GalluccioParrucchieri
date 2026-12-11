// Primo posto libero: card con il filo oro, il lampo e "Prendilo", che porta alla conferma con un
// tocco (DESIGN.md, componente "Primo posto libero"). Con il testo grande la pillola va sotto.
import { useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona } from '@/components/icona';
import { Pillola } from '@/components/pillola';
import { Etichetta, Testo } from '@/components/testo';
import { tema } from '@/theme';

/** Oltre questa scala del testo la riga diventa una colonna (testo sopra, azione sotto). */
export const scalaTestoInColonna = 1.3;

export type PropsPrimoPosto = {
  /** "Luigi". */
  barbiere: string;
  /** "domani alle 9:30". */
  quando: string;
  onPrendilo: () => void;
  inCaricamento?: boolean;
  disattivato?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function PrimoPosto({
  barbiere,
  quando,
  onPrendilo,
  inCaricamento,
  disattivato,
  style,
  testID,
}: PropsPrimoPosto) {
  const inColonna = useWindowDimensions().fontScale > scalaTestoInColonna;
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'stretch' : 'center',
          gap: tema.spazio.s,
          padding: tema.spazio.m,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderColor: tema.colori.oro,
          backgroundColor: tema.colori.superficie,
        },
        style,
      ]}
    >
      <View style={{ flex: inColonna ? undefined : 1, flexDirection: 'row', gap: tema.spazio.s }}>
        <Icona nome="primoPosto" colore="oro" decorativa />
        <View style={{ flex: 1, gap: tema.spazio.xxs }} accessible>
          <Etichetta colore="oro">Primo posto libero</Etichetta>
          <Testo stile="riga">{`${barbiere} · ${quando}`}</Testo>
        </View>
      </View>
      <Pillola
        titolo="Prendilo"
        variante="principale"
        onPress={onPrendilo}
        inCaricamento={inCaricamento}
        disattivata={disattivato}
        etichetta={`Prendilo: ${barbiere}, ${quando}`}
      />
    </View>
  );
}

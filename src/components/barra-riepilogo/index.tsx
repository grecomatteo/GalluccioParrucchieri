// Barra di riepilogo dei passi della prenotazione: galleggia in basso sopra il contenuto, con la
// scelta fatta a sinistra e l'azione principale a destra; con il testo grande l'azione va sotto,
// a tutta larghezza, così il riepilogo non si taglia. La posizione la decide la schermata.
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { scalaTestoInColonna } from '@/components/primo-posto';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { useScalaTesto } from '@/theme/scala-sito';
import { tema } from '@/theme';

export type PropsBarraRiepilogo = {
  /** "Gio 10 · 17:30". */
  titolo: string;
  /** "Sfumatura · Luigi · 40 min". */
  sottotitolo?: string;
  azione: string;
  onAzione: () => void;
  disattivato?: boolean;
  inCaricamento?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function BarraRiepilogo({
  titolo,
  sottotitolo,
  azione,
  onAzione,
  disattivato,
  inCaricamento,
  style,
  testID,
}: PropsBarraRiepilogo) {
  const inColonna = useScalaTesto() > scalaTestoInColonna;
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'stretch' : 'center',
          gap: tema.spazio.s,
          padding: tema.spazio.s,
          paddingLeft: tema.spazio.m,
          borderRadius: tema.raggio.pannello,
          borderWidth: 1,
          borderColor: tema.colori.bordo,
          backgroundColor: tema.colori.superficie,
          boxShadow: tema.ombra.sospeso,
        },
        style,
      ]}
    >
      <View style={{ flex: inColonna ? undefined : 1, gap: tema.spazio.xxs }} accessible>
        <Testo stile="riga" cifreFisse>
          {titolo}
        </Testo>
        {sottotitolo ? <Testo stile="secondario">{sottotitolo}</Testo> : null}
      </View>
      <Pulsante
        titolo={azione}
        onPress={onAzione}
        disattivato={disattivato}
        inCaricamento={inCaricamento}
      />
    </View>
  );
}

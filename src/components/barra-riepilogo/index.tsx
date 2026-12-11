// Barra di riepilogo dei passi della prenotazione: galleggia in basso sopra il contenuto, con
// la scelta fatta a sinistra e l'azione principale a destra. La posizione la decide la schermata.
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsBarraRiepilogo = {
  /** "Gio 10 · 17:30". */
  titolo: string;
  /** "Sfumatura · Luigi · 40 min". */
  sottotitolo?: string;
  azione: string;
  onAzione: () => void;
  disattivata?: boolean;
  inCaricamento?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function BarraRiepilogo({
  titolo,
  sottotitolo,
  azione,
  onAzione,
  disattivata,
  inCaricamento,
  style,
  testID,
}: PropsBarraRiepilogo) {
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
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
      <View style={{ flex: 1, gap: tema.spazio.xxs }} accessible>
        <Testo stile="riga" cifreFisse numberOfLines={2}>
          {titolo}
        </Testo>
        {sottotitolo ? (
          <Testo stile="secondario" numberOfLines={2}>
            {sottotitolo}
          </Testo>
        ) : null}
      </View>
      <Pulsante
        titolo={azione}
        onPress={onAzione}
        disattivato={disattivata}
        inCaricamento={inCaricamento}
      />
    </View>
  );
}

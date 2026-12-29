// Azione scritta senza fondo né bordo: "Dai prima un'occhiata", "Password dimenticata?",
// "Invia di nuovo". Per le azioni secondarie che non meritano un pulsante. L'area da toccare è
// comunque alta almeno 44.
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema, type NomeColore } from '@/theme';

export type PropsAzioneTesto = {
  titolo: string;
  onPress: () => void;
  /** Di base il testo chiaro; `oro` per l'azione che il cliente sta aspettando; `suOro` sul fondo oro. */
  colore?: Extract<NomeColore, 'testo' | 'oro' | 'suOro'>;
  disattivata?: boolean;
  /** Il titolo resta al centro anche quando, con il testo grande, va su più righe. */
  centrata?: boolean;
  /** Detto per intero quando il titolo da solo non basta ("Invia di nuovo il codice"). */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function AzioneTesto({
  titolo,
  onPress,
  colore = 'testo',
  disattivata = false,
  centrata = false,
  etichetta,
  style,
  testID,
}: PropsAzioneTesto) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disattivata}
      accessibilityRole="button"
      accessibilityLabel={etichetta ?? titolo}
      aria-disabled={disattivata}
      style={({ pressed }) => [
        {
          minHeight: tema.misura.areaToccabileMinima,
          justifyContent: 'center',
          alignSelf: 'center',
          paddingHorizontal: tema.spazio.s,
          opacity: disattivata ? tema.opacita.disattivato : pressed ? tema.opacita.premuto : 1,
        },
        style,
      ]}
    >
      <Testo stile="pulsante" colore={colore} style={centrata && { textAlign: 'center' }}>
        {titolo}
      </Testo>
    </Pressable>
  );
}

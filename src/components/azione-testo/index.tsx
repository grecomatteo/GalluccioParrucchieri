// Azione scritta senza fondo né bordo: "Dai prima un'occhiata", "Password dimenticata?",
// "Invia di nuovo". Per le azioni secondarie che non meritano un pulsante. L'area da toccare è
// comunque alta almeno 44.
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import type { StatoPressione } from '@/components/stato-pressione';
import { Testo } from '@/components/testo';
import { tema, type NomeColore } from '@/theme';

export type PropsAzioneTesto = {
  titolo: string;
  onPress: () => void;
  /**
   * Di base il testo chiaro; `oro`, di solito `aFilo="sinistra"`, per aprire un'altra pagina o per
   * l'azione che il cliente sta aspettando; `suOro` sul fondo oro.
   */
  colore?: Extract<NomeColore, 'testo' | 'oro' | 'suOro'>;
  disattivata?: boolean;
  /** Il titolo resta al centro anche quando, con il testo grande, va su più righe. */
  centrata?: boolean;
  /**
   * La scritta finisce sul bordo di quel lato, in linea con il resto: sporge solo l'area da toccare.
   * A destra vale anche quando, in una riga stretta, l'azione va a capo e finisce a sinistra.
   */
  aFilo?: 'sinistra' | 'destra';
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
  aFilo,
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
        // Con il testo grande va a capo invece di uscire dallo schermo. A filo si restringe e basta: il
        // 100% non conta la parte che sporge, e la scritta andrebbe a capo anche con il posto libero.
        aFilo ? { flexShrink: 1 } : { maxWidth: '100%' },
        aFilo === 'destra' && { marginHorizontal: -tema.spazio.s },
        aFilo === 'sinistra' && { alignSelf: 'flex-start', marginLeft: -tema.spazio.s },
        style,
      ]}
    >
      {({ hovered }: StatoPressione) => (
        <Testo
          stile="pulsante"
          colore={colore}
          style={[
            centrata && { textAlign: 'center' },
            hovered && !disattivata && { textDecorationLine: 'underline' },
          ]}
        >
          {titolo}
        </Testo>
      )}
    </Pressable>
  );
}

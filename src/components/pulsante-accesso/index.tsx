// Pulsante di accesso: quadrato con il solo marchio (Apple, Google) o la busta dell'email.
// Tutti della stessa misura, come chiedono Apple e Google. I marchi sono quelli ufficiali e
// arrivano da `assets/marchi/` come figli (`<Marchio nome="apple" />`); il nome per lo screen reader è obbligatorio.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { tema } from '@/theme';

export type PropsPulsanteAccesso = {
  /** Detto per intero: "Continua con Apple", "Continua con Google", "Continua con l'email". */
  etichetta: string;
  /** `marchi`: fondo bianco, per Apple e Google. `oro`: l'email, azione del salone. */
  fondo: 'marchi' | 'oro';
  onPress: () => void;
  inCaricamento?: boolean;
  disattivato?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function PulsanteAccesso({
  etichetta,
  fondo,
  onPress,
  inCaricamento = false,
  disattivato = false,
  children,
  style,
  testID,
}: PropsPulsanteAccesso) {
  const fermo = disattivato || inCaricamento;
  const colore = fondo === 'oro' ? tema.colori.oro : tema.colori.fondoMarchi;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={fermo}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      accessibilityState={{ disabled: fermo, busy: inCaricamento }}
      style={({ pressed }) => [
        {
          width: tema.misura.pulsanteAccesso,
          height: tema.misura.pulsanteAccesso,
          borderRadius: tema.raggio.riga,
          backgroundColor: colore,
          // Google chiede il filo grigio intorno al pulsante bianco; Apple lo ammette.
          borderWidth: fondo === 'marchi' ? 1 : 0,
          borderColor: tema.colori.bordoMarchi,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        },
        pressed && !fermo && { opacity: opacitaPremuto },
        disattivato && { opacity: opacitaDisattivato },
        style,
      ]}
    >
      <View style={{ opacity: inCaricamento ? 0 : 1 }}>{children}</View>
      {inCaricamento ? (
        <ActivityIndicator
          testID="pulsante-accesso-in-caricamento"
          color={tema.colori.suChiaro}
          style={{ position: 'absolute' }}
        />
      ) : null}
    </Pressable>
  );
}

const opacitaPremuto = 0.85;
const opacitaDisattivato = 0.4;

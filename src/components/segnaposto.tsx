// Componenti SEGNAPOSTO per le prime schermate di accesso: solo funzione, nessuna grafica.
// Spariscono quando arrivano i componenti del design system (DESIGN.md, src/components/ della tappa 1):
// le schermate li useranno al posto di questi, senza cambiare la logica.
import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

export function Schermata({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <ScrollView contentContainerStyle={stili.schermata} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={stili.titolo}>
        {titolo}
      </Text>
      {children}
    </ScrollView>
  );
}

export function Campo({
  etichetta,
  errore,
  ...props
}: TextInputProps & { etichetta: string; errore?: string }) {
  return (
    <View style={stili.campo}>
      <Text>{etichetta}</Text>
      <TextInput accessibilityLabel={etichetta} style={stili.input} {...props} />
      {errore ? <Text accessibilityRole="alert">{errore}</Text> : null}
    </View>
  );
}

export function Interruttore({
  etichetta,
  valore,
  onCambia,
  errore,
}: {
  etichetta: string;
  valore: boolean;
  onCambia: (valore: boolean) => void;
  errore?: string;
}) {
  return (
    <View style={stili.campo}>
      {/* Tutta la riga è toccabile (almeno 44 punti) e viene letta una volta sola come interruttore. */}
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={etichetta}
        accessibilityState={{ checked: valore }}
        onPress={() => onCambia(!valore)}
        style={stili.riga}
      >
        <Switch
          value={valore}
          onValueChange={onCambia}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <Text style={stili.testoRiga}>{etichetta}</Text>
      </Pressable>
      {errore ? <Text accessibilityRole="alert">{errore}</Text> : null}
    </View>
  );
}

export function Pulsante({
  testo,
  onPress,
  disabilitato,
}: {
  testo: string;
  onPress: () => void;
  disabilitato?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabilitato }}
      disabled={disabilitato}
      onPress={onPress}
      style={stili.pulsante}
    >
      <Text>{testo}</Text>
    </Pressable>
  );
}

export function Avviso({ testo }: { testo: string | null }) {
  return testo ? <Text accessibilityRole="alert">{testo}</Text> : null;
}

/** Sagoma grigia mentre si carica (lo skeleton vero arriva con il design system). */
export function Sagoma({ righe = 3 }: { righe?: number }) {
  return (
    <View accessibilityLabel="Caricamento" style={stili.schermata}>
      {Array.from({ length: righe }, (_, i) => (
        <View key={i} style={stili.sagoma} />
      ))}
    </View>
  );
}

const stili = StyleSheet.create({
  schermata: { padding: 24, gap: 16 },
  titolo: { fontSize: 24, fontWeight: 'bold' },
  campo: { gap: 4 },
  input: { borderWidth: 1, padding: 12, minHeight: 44 },
  riga: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  testoRiga: { flexShrink: 1 },
  pulsante: {
    borderWidth: 1,
    padding: 12,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sagoma: { height: 44, borderWidth: 1, opacity: 0.3 },
});

// Riga di elenco: nome, una riga sotto, a destra un numero o la freccia. Clienti, storico, impostazioni.
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsRiga = {
  titolo: string;
  sottotitolo?: string;
  /** Numero o breve valore a destra, a cifre fisse (orario, conteggio). */
  valore?: string;
  /** Se c'è, la riga si tocca e mostra la freccia. */
  onPress?: () => void;
  /** Separatore sotto la riga; l'ultima di un elenco non lo ha. */
  separatore?: boolean;
  /** Nome per lo screen reader se quello composto da titolo, sottotitolo e valore non basta. */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function RigaDiElenco({
  titolo,
  sottotitolo,
  valore,
  onPress,
  separatore = true,
  etichetta,
  style,
  testID,
}: PropsRiga) {
  const nome = etichetta ?? [titolo, sottotitolo, valore].filter(Boolean).join(', ');
  const contenuto = (
    <>
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga">{titolo}</Testo>
        {sottotitolo ? <Testo stile="secondario">{sottotitolo}</Testo> : null}
      </View>
      {valore ? (
        <Testo stile="riga" cifreFisse>
          {valore}
        </Testo>
      ) : null}
      {onPress ? <Icona nome="avanti" colore="testoSecondario" decorativa /> : null}
    </>
  );
  const stileRiga = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: tema.spazio.s,
    minHeight: tema.misura.areaToccabileMinima,
    paddingVertical: tema.spazio.s,
    borderBottomWidth: separatore ? 1 : 0,
    borderBottomColor: tema.colori.bordo,
  };

  if (!onPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={nome} style={[stileRiga, style]}>
        {contenuto}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={nome}
      style={({ pressed }) => [stileRiga, pressed && { opacity: opacitaPremuto }, style]}
    >
      {contenuto}
    </Pressable>
  );
}

/** Una riga premuta si attenua appena: il fondo resta quello della pagina. */
export const opacitaPremuto = 0.6;

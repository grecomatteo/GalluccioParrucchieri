// Giorno della striscia del passo 2: sigla e numero; selezionato chiaro con testo nero. Si mostrano
// solo i giorni con almeno un orario libero (DESIGN.md, componente "Giorno").
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsTesseraGiorno = {
  /** "Gio": il maiuscolo lo fa lo stile. */
  sigla: string;
  numero: number;
  selezionato: boolean;
  onPress: () => void;
  /** Per lo screen reader: "Giovedì 10 dicembre, 6 orari liberi". */
  etichetta: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function TesseraGiorno({
  sigla,
  numero,
  selezionato,
  onPress,
  etichetta,
  style,
  testID,
}: PropsTesseraGiorno) {
  const colore = selezionato ? 'suOro' : 'testo';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-selected={selezionato}
      style={({ pressed }) => [
        {
          minHeight: tema.misura.tesseraGiorno,
          minWidth: tema.misura.tesseraGiorno - tema.spazio.xs,
          paddingHorizontal: tema.spazio.xs,
          paddingVertical: tema.spazio.xs,
          borderRadius: tema.raggio.controllo,
          backgroundColor: selezionato ? tema.colori.testo : tema.colori.superficie,
          alignItems: 'center',
          justifyContent: 'center',
        },
        pressed && !selezionato && { backgroundColor: tema.colori.superficieAlta },
        style,
      ]}
    >
      <Testo stile="etichetta" colore={selezionato ? 'suOro' : 'testoSecondario'}>
        {sigla}
      </Testo>
      <Testo stile="numero" colore={colore} cifreFisse>
        {String(numero)}
      </Testo>
    </Pressable>
  );
}

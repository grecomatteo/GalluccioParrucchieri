// Giorno della striscia del passo 2: sigla e numero; selezionato chiaro con testo nero. Si mostrano
// solo i giorni con almeno un orario libero (DESIGN.md, componente "Giorno"). È una scelta
// esclusiva: va dentro un `GruppoScelte` ("Giorno").
import {
  Pressable,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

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
      onKeyDown={spazioSuSito(onPress)}
      accessibilityRole="radio"
      accessibilityLabel={etichetta}
      aria-checked={selezionato}
      style={(stato: StatoPressione) => [
        {
          minHeight: tema.misura.tesseraGiorno,
          minWidth: tema.misura.areaToccabileMinima,
          padding: tema.spazio.xs,
          borderRadius: tema.raggio.controllo,
          backgroundColor: selezionato
            ? tema.colori.testo
            : stato.hovered || stato.pressed
              ? tema.colori.superficieAlta
              : tema.colori.superficie,
          alignItems: 'center',
          justifyContent: 'center',
        },
        stato.pressed && selezionato && { opacity: tema.opacita.premutoPieno },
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

/** La striscia dei giorni in caricamento. Va in un `GruppoSkeleton`. */
export function GiorniSkeleton({ quanti = 6 }: { quanti?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
      {Array.from({ length: quanti }, (_, i) => (
        <Skeleton
          key={i}
          altezza={tema.misura.tesseraGiorno}
          raggio="controllo"
          style={{ flex: 1 }}
        />
      ))}
    </View>
  );
}

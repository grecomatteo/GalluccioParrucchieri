// Orario libero del passo 2: tessera alta almeno 48 (cresce col testo), selezionata in oro (è la
// scelta che "Conferma" userà). Si mostrano solo orari liberi, divisi in mattina e pomeriggio. È
// una scelta esclusiva: va dentro un `GruppoScelte` ("Orario").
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

export type PropsTesseraOrario = {
  /** "17:30". */
  ora: string;
  selezionato: boolean;
  onPress: () => void;
  /** Per lo screen reader: "Giovedì 10 dicembre, 17:30, libero". */
  etichetta: string;
  /** `superficie` dentro un pannello o una card: il fondo della tessera è un gradino più chiaro. */
  tono?: 'sfondo' | 'superficie';
  /**
   * Solo per lo staff: l'orario lascerebbe un buco che un cliente non potrebbe prenotare (0040).
   * Filo tratteggiato `bordo-forte`, come i blocchi fuori orario dell'agenda; l'etichetta lo dice.
   */
  buco?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function TesseraOrario({
  ora,
  selezionato,
  onPress,
  etichetta,
  tono = 'sfondo',
  buco = false,
  style,
  testID,
}: PropsTesseraOrario) {
  const fondo = tono === 'superficie' ? tema.colori.superficieAlta : tema.colori.superficie;
  const filo = buco && !selezionato;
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
          minHeight: tema.misura.tesseraOrario,
          minWidth: tema.misura.areaToccabileMinima,
          // Il filo sta dentro la misura: con o senza, le tessere della riga sono larghe uguali.
          paddingHorizontal: tema.spazio.s - (filo ? 1 : 0),
          borderRadius: tema.raggio.controllo,
          backgroundColor: selezionato
            ? stato.hovered
              ? tema.colori.oroAcceso
              : tema.colori.oro
            : stato.hovered || stato.pressed
              ? tono === 'superficie'
                ? tema.colori.bordoForte
                : tema.colori.superficieAlta
              : fondo,
          alignItems: 'center',
          justifyContent: 'center',
        },
        filo && {
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: tema.colori.bordoForte,
        },
        stato.pressed && selezionato && { opacity: tema.opacita.premutoPieno },
        style,
      ]}
    >
      <Testo stile="pulsante" colore={selezionato ? 'suOro' : 'testo'} cifreFisse>
        {ora}
      </Testo>
    </Pressable>
  );
}

/** Il posto vuoto a fine griglia: largo come una tessera, così l'ultima riga è uguale alle altre. */
export function PostoVuoto() {
  return <View style={{ flex: 1, paddingHorizontal: tema.spazio.s }} />;
}

/** Griglia di orari in caricamento: la stessa forma. Va in un `GruppoSkeleton`. */
export function OrariSkeleton({
  righe = 2,
  perRiga = 3,
  spazio = tema.spazio.xs,
}: {
  righe?: number;
  perRiga?: number;
  /** Lo stesso spazio tra le tessere della griglia che arriva. */
  spazio?: number;
}) {
  return (
    <View style={{ gap: spazio }}>
      {Array.from({ length: righe }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: spazio }}>
          {Array.from({ length: perRiga }, (_, c) => (
            <Skeleton
              key={c}
              altezza={tema.misura.tesseraOrario}
              raggio="controllo"
              style={{ flex: 1 }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

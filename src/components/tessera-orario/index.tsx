// Orario libero del passo 2: tessera alta 48 (cresce col testo), selezionata in oro (è la scelta
// che "Conferma" userà). Si mostrano solo orari liberi, divisi in mattina e pomeriggio.
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsTesseraOrario = {
  /** "17:30". */
  ora: string;
  selezionato: boolean;
  onPress: () => void;
  /** Per lo screen reader: "Giovedì 10 dicembre, 17:30, libero". */
  etichetta: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function TesseraOrario({
  ora,
  selezionato,
  onPress,
  etichetta,
  style,
  testID,
}: PropsTesseraOrario) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-selected={selezionato}
      style={({ pressed }) => [
        {
          minHeight: tema.misura.tesseraOrario,
          paddingHorizontal: tema.spazio.s,
          borderRadius: tema.raggio.controllo,
          backgroundColor: selezionato ? tema.colori.oro : tema.colori.superficie,
          alignItems: 'center',
          justifyContent: 'center',
        },
        pressed && !selezionato && { backgroundColor: tema.colori.superficieAlta },
        style,
      ]}
    >
      <Testo stile="pulsante" colore={selezionato ? 'suOro' : 'testo'} cifreFisse>
        {ora}
      </Testo>
    </Pressable>
  );
}

/** Griglia di orari in caricamento: la stessa forma, tre per riga. */
export function OrariSkeleton({ righe = 2 }: { righe?: number }) {
  return (
    <View style={{ gap: tema.spazio.xs }}>
      {Array.from({ length: righe }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
          {[0, 1, 2].map((c) => (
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

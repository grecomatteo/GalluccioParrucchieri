// Segmenti: due o tre viste della stessa schermata ("Prossimi", "Passati"). Una barra in
// `superficie` con la voce scelta su fondo chiaro, come nella schermata 14. Per lo screen reader
// sono schede (`tablist`/`tab`) con lo stato "selezionata"; si toccano anche con la tastiera.
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { scalaMassimaControlli, useFinestraPiccola } from '@/theme/scala-sito';

export type Segmento<T extends string> = { valore: T; titolo: string };

export type PropsSegmenti<T extends string> = {
  voci: readonly Segmento<T>[];
  scelto: T;
  onCambia: (valore: T) => void;
  /** Nome del gruppo per lo screen reader ("Appuntamenti"). */
  etichetta: string;
  /** Una voce sotto l'altra: con tre voci e il testo grande in riga si sovrapporrebbero. */
  inColonna?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Segmenti<T extends string>({
  voci,
  scelto,
  onCambia,
  etichetta,
  inColonna = false,
  style,
}: PropsSegmenti<T>) {
  // Tutte larghe uguali. Con tre voci su un telefono strettissimo "Settimana" non ci starebbe: lì
  // ognuna parte dalla larghezza della sua scritta.
  const stretta = useFinestraPiccola() && voci.length > 2;
  const larghezza = { flexGrow: 1, flexShrink: 1, flexBasis: stretta ? 'auto' : 0 } as const;
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={etichetta}
      style={[
        {
          flexDirection: inColonna ? 'column' : 'row',
          padding: tema.spazio.xxs,
          gap: tema.spazio.xxs,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderColor: tema.colori.bordo,
          backgroundColor: tema.colori.superficie,
        },
        style,
      ]}
    >
      {voci.map((v) => {
        const attivo = v.valore === scelto;
        return (
          <Pressable
            key={v.valore}
            testID={`segmento-${v.valore}`}
            onPress={() => {
              if (!attivo) onCambia(v.valore);
            }}
            accessibilityRole="tab"
            accessibilityLabel={v.titolo}
            aria-selected={attivo}
            style={({ pressed }) => ({
              ...(!inColonna && larghezza),
              minHeight: tema.misura.areaToccabileMinima,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: tema.spazio.s,
              borderRadius: tema.raggio.controllo,
              backgroundColor: attivo ? tema.colori.testo : 'transparent',
              opacity: pressed && !attivo ? tema.opacita.premuto : 1,
            })}
          >
            <Testo
              stile="pulsante"
              colore={attivo ? 'suChiaro' : 'testoSecondario'}
              maxFontSizeMultiplier={scalaMassimaControlli}
              style={{ textAlign: 'center' }}
            >
              {v.titolo}
            </Testo>
          </Pressable>
        );
      })}
    </View>
  );
}

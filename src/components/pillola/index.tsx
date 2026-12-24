// Pillola: azione breve dentro una riga ("Prendilo", "Sposta", "Riprenota"). Alta almeno 44, raggio
// `controllo` come nelle schermate approvate. `principale` è oro pieno (l'azione della vista, una
// sola); `contorno` ha il filo `bordo-forte`. Col mouse sopra: `oro-acceso` o `superficie-alta`.
// Sulla card oro: `suOro` è scura piena (testo chiaro), `contornoSuOro` ha il filo e il testo scuri.
import {
  ActivityIndicator,
  Pressable,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Testo } from '@/components/testo';
import { scalaMassimaControlli } from '@/theme/scala-sito';
import { tema, type NomeColore } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export type VariantePillola = 'principale' | 'contorno' | 'suOro' | 'contornoSuOro';

const aspetto: Record<
  VariantePillola,
  { fondo: string; fondoSopra: string; filo: string | null; testo: NomeColore; piena: boolean }
> = {
  principale: {
    fondo: tema.colori.oro,
    fondoSopra: tema.colori.oroAcceso,
    filo: null,
    testo: 'suOro',
    piena: true,
  },
  contorno: {
    fondo: 'transparent',
    fondoSopra: tema.colori.superficieAlta,
    filo: tema.colori.bordoForte,
    testo: 'testo',
    piena: false,
  },
  suOro: {
    fondo: tema.colori.suOro,
    fondoSopra: tema.colori.superficie,
    filo: null,
    testo: 'testo',
    piena: true,
  },
  contornoSuOro: {
    fondo: 'transparent',
    fondoSopra: tema.colori.oroAcceso,
    filo: tema.colori.suOro,
    testo: 'suOro',
    piena: false,
  },
};

export type PropsPillola = {
  titolo: string;
  onPress: () => void;
  variante?: VariantePillola;
  disattivata?: boolean;
  inCaricamento?: boolean;
  /** Nome per lo screen reader se la scritta da sola non basta ("Prendilo: oggi alle 18:15, con Dario"). */
  etichetta?: string;
  /**
   * Pillola di una scelta esclusiva (il barbiere nell'agenda): dentro un `GruppoScelte`, letta come
   * opzione; quella scelta è chiara con il testo scuro, come la voce scelta dei segmenti.
   */
  selezionata?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const sceltaChiara = {
  fondo: tema.colori.testo,
  fondoSopra: tema.colori.testo,
  filo: null,
  testo: 'suChiaro',
  piena: true,
} as const;

export function Pillola({
  titolo,
  onPress,
  variante = 'contorno',
  disattivata = false,
  inCaricamento = false,
  etichetta,
  selezionata,
  style,
  testID,
}: PropsPillola) {
  const a = selezionata ? sceltaChiara : aspetto[variante];
  const scelta = selezionata !== undefined;
  const fermo = disattivata || inCaricamento;
  const coloreTesto = a.testo;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={fermo}
      accessibilityRole={scelta ? 'radio' : 'button'}
      aria-checked={scelta ? selezionata : undefined}
      accessibilityLabel={etichetta ?? titolo}
      aria-disabled={fermo}
      aria-busy={inCaricamento}
      style={(stato: StatoPressione) => [
        {
          minHeight: tema.misura.areaToccabileMinima,
          minWidth: tema.misura.areaToccabileMinima,
          // Mai più larga del suo spazio: con il testo grande il titolo va a capo.
          maxWidth: '100%',
          paddingHorizontal: tema.spazio.s,
          paddingVertical: tema.spazio.xxs,
          borderRadius: tema.raggio.controllo,
          // Il filo c'è sempre, del colore del fondo se non si vede: scelta o no, la pillola è larga
          // uguale e le vicine non si spostano.
          borderWidth: 1,
          borderColor: a.filo ?? (stato.hovered && !fermo ? a.fondoSopra : a.fondo),
          backgroundColor: stato.hovered && !fermo ? a.fondoSopra : a.fondo,
          alignItems: 'center',
          justifyContent: 'center',
        },
        stato.pressed &&
          !fermo && { opacity: a.piena ? tema.opacita.premutoPieno : tema.opacita.premuto },
        disattivata && { opacity: tema.opacita.disattivato },
        style,
      ]}
    >
      <View style={{ maxWidth: '100%', opacity: inCaricamento ? 0 : 1 }}>
        <Testo
          stile="pulsante"
          colore={coloreTesto}
          maxFontSizeMultiplier={scalaMassimaControlli}
          style={{ textAlign: 'center' }}
        >
          {titolo}
        </Testo>
      </View>
      {inCaricamento ? (
        <ActivityIndicator
          testID="pillola-in-caricamento"
          color={tema.colori[coloreTesto]}
          style={{ position: 'absolute' }}
        />
      ) : null}
    </Pressable>
  );
}

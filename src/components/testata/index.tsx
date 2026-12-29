// Testata delle schermate fuori dal menu (accesso, poi le sottopagine del profilo): freccia per
// tornare indietro a sinistra e, al centro, l'etichetta in maiuscoletto: da dove si arriva. È
// l'unica scritta piccola sopra il titolo; se ripeterebbe il titolo non si mette.
// L'etichetta non si taglia mai: con il testo ingrandito, se accanto alla freccia non sta, va sotto.
// Il titolo grande della schermata sta sotto, nel contenuto (`Titolo livello="l"`).
import { Pressable, View } from 'react-native';

import { Icona } from '@/components/icona';
import { Etichetta } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

export type PropsTestata = {
  /** "Home", "Passo 1 di 2"… Il maiuscolo lo fa lo stile. Senza, c'è solo la freccia. */
  etichetta?: string;
  onIndietro: () => void;
  /** Per lo screen reader, se la freccia non torna alla schermata di prima ("Vai alla Home"). */
  nomeIndietro?: string;
};

export function Testata({ etichetta, onIndietro, nomeIndietro }: PropsTestata) {
  const lato = tema.misura.areaToccabileMinima;
  const inColonna = useInColonna();
  return (
    <View
      testID="testata"
      style={{
        flexDirection: 'row',
        flexWrap: inColonna ? 'wrap' : 'nowrap',
        alignItems: 'center',
        minHeight: lato,
      }}
    >
      <PulsanteIndietro onPress={onIndietro} nome={nomeIndietro} />
      {etichetta ? (
        <Etichetta
          style={inColonna ? { flexShrink: 1, maxWidth: '100%' } : { flex: 1, textAlign: 'center' }}
        >
          {etichetta}
        </Etichetta>
      ) : null}
      {/* Spazio pari alla freccia, così l'etichetta resta al centro dello schermo. */}
      {inColonna || !etichetta ? null : <View style={{ width: lato - tema.spazio.s }} />}
    </View>
  );
}

/** La freccia "Indietro", con l'area toccabile minima (44 punti), in linea con il margine. */
function PulsanteIndietro({ onPress, nome = 'Indietro' }: { onPress: () => void; nome?: string }) {
  const lato = tema.misura.areaToccabileMinima;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={nome}
      hitSlop={tema.spazio.xs}
      style={({ pressed }) => ({
        width: lato,
        height: lato,
        marginLeft: -tema.spazio.s,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome="indietro" misura="riga" decorativa />
    </Pressable>
  );
}

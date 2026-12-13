// Testata delle schermate fuori dal menu (accesso, poi le sottopagine del profilo): freccia per
// tornare indietro a sinistra e, al centro, l'etichetta della schermata in maiuscoletto.
// Il titolo grande della schermata sta sotto, nel contenuto (`Titolo livello="l"`).
import { Pressable, View } from 'react-native';

import { Icona } from '@/components/icona';
import { Etichetta } from '@/components/testo';
import { tema } from '@/theme';

export type PropsTestata = {
  /** "Nuovo account", "Conferma email"… Il maiuscolo lo fa lo stile. */
  etichetta: string;
  onIndietro: () => void;
};

export function Testata({ etichetta, onIndietro }: PropsTestata) {
  const lato = tema.misura.areaToccabileMinima;
  return (
    <View testID="testata" style={{ flexDirection: 'row', alignItems: 'center', minHeight: lato }}>
      <PulsanteIndietro onPress={onIndietro} />
      <Etichetta numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
        {etichetta}
      </Etichetta>
      {/* Spazio pari alla freccia, così l'etichetta resta al centro dello schermo. */}
      <View style={{ width: lato - tema.spazio.s }} />
    </View>
  );
}

/**
 * La freccia "Indietro", con l'area toccabile minima (44 punti). Anche nell'intestazione delle
 * sottopagine del profilo sul sito, dove quella di React Navigation era di 30 (report di prova
 * 0.2.0, P7).
 */
export function PulsanteIndietro({
  onPress,
  rientro = true,
}: {
  onPress: () => void;
  /** Rientra a sinistra del margine della schermata; non nell'intestazione, che ha il suo. */
  rientro?: boolean;
}) {
  const lato = tema.misura.areaToccabileMinima;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Indietro"
      hitSlop={tema.spazio.xs}
      style={({ pressed }) => ({
        width: lato,
        height: lato,
        marginLeft: rientro ? -tema.spazio.s : 0,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome="indietro" misura="riga" decorativa />
    </Pressable>
  );
}

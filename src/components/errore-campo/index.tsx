// L'errore di un campo o di una scelta, sotto di lui: icona e testo rosso, sempre uguale. Lo screen
// reader lo dice appena compare. Un errore che vale per tutta la schermata sta in `AvvisoInLinea`.
import { View } from 'react-native';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { IconaPrimaRiga } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsErroreCampo = {
  children: string;
  /** Per collegare il testo al campo sul sito (`aria-describedby`). */
  nativeID?: string;
};

export function ErroreCampo({ children, nativeID }: PropsErroreCampo) {
  useAnnuncioSuIphone(children, { appenaCompare: true });
  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'flex-start' }}
    >
      <IconaPrimaRiga accanto="secondario" nome="errore" colore="pericolo" decorativa />
      <Testo nativeID={nativeID} stile="secondario" colore="pericolo" style={{ flex: 1 }}>
        {children}
      </Testo>
    </View>
  );
}

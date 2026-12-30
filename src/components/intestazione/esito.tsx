// Una pagina che finisce lì: la cosa non c'è più, non si può fare, è già fatta. Titolo, perché, e un
// solo pulsante per proseguire. `principale` se porta avanti ("Vedi quello nuovo"), altrimenti torna
// solo indietro ed è secondario.
import { View } from 'react-native';

import { Intestazione } from '@/components/intestazione';
import { Pulsante } from '@/components/pulsante';
import { tema } from '@/theme';

export type PropsEsitoPagina = {
  titolo: string;
  children: string;
  azione: { titolo: string; onPress: () => void; principale?: boolean; testID?: string };
  testID?: string;
};

export function EsitoPagina({ titolo, children, azione, testID }: PropsEsitoPagina) {
  const { principale = false, ...pulsante } = azione;
  return (
    <View style={{ gap: tema.spazio.m }} testID={testID}>
      <Intestazione titolo={titolo}>{children}</Intestazione>
      <Pulsante {...pulsante} variante={principale ? 'principale' : 'secondario'} />
    </View>
  );
}

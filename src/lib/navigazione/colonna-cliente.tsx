// Contenitore delle schermate del cliente: fondo del tema, margini di sistema in alto, una colonna
// centrata che su schermo medio e largo non supera la larghezza di lettura (T1-05), e spazio in
// fondo perché il menu non copra l'ultima riga.
import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tema } from '@/theme';

import { useSpazioSottoIlMenu } from './menu-cliente';

type Props = {
  children: ReactNode;
  /** Contenuto al centro dello schermo (schermate brevi, come "Arriva con la prossima versione"). */
  centrata?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function ColonnaCliente({ children, centrata = false, style }: Props) {
  const { top } = useSafeAreaInsets();
  const spazioSotto = useSpazioSottoIlMenu();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: tema.colori.sfondo }}
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: 'center',
        paddingTop: top + tema.spazio.m,
        paddingBottom: spazioSotto,
        paddingHorizontal: tema.spazio.margineSchermata,
      }}
    >
      <View
        style={[
          {
            width: '100%',
            maxWidth: tema.larghezza.colonnaCliente,
            gap: tema.spazio.traGruppi,
          },
          centrata && { flex: 1, justifyContent: 'center' },
          style,
        ]}
      >
        {children}
      </View>
    </ScrollView>
  );
}

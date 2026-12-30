// Sotto una voce del Salone: perché i clienti non la vedono ("Nascosto", "Spento · 3 foto"). L'occhio
// barrato e le parole in `testoTenue`, uguali per servizi, barbieri, categorie e prodotti.
import { View } from 'react-native';

import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export function MotivoNascosto({ children }: { children: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xxs }}>
      <Icona nome="nascondi" colore="testoTenue" misura="blocco" decorativa />
      <Testo stile="secondario" colore="testoTenue" style={{ flexShrink: 1 }}>
        {children}
      </Testo>
    </View>
  );
}

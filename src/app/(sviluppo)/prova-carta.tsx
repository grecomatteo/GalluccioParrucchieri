// La carta che si muove, da sola: serve a misurarne la fluidità (scripts/fluidita-carta.js) senza il
// peso del resto del catalogo. Solo in sviluppo, come il catalogo.
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartaVivaDiProva } from '@/components/catalogo/carta-viva-di-prova';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tema } from '@/theme';

export default function ProvaCarta() {
  const margini = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: tema.colori.sfondo }}
      contentContainerStyle={{
        paddingHorizontal: tema.spazio.margineSchermata,
        paddingTop: margini.top + tema.spazio.xxl,
      }}
    >
      <TitoloPagina titolo="Prova della carta" />
      <CartaVivaDiProva />
    </ScrollView>
  );
}

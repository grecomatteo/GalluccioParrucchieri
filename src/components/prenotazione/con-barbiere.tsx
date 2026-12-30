// Al passo 1, quando si arriva da "Prenota con Andrea": dice con chi, e si può cambiare idea. Un
// barbiere che non c'è (indirizzo vecchio o inventato) non mostra niente: il passo 2 lo tratta come
// "Chiunque" e lo dice.
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Testo } from '@/components/testo';
import { useBarbieri } from '@/lib/salone';
import { tema } from '@/theme';

export function ConBarbiere({ id, onChiunque }: { id: string; onChiunque: () => void }) {
  const nome = useBarbieri().data?.find((b) => b.id === id)?.nome;
  if (!nome) return null;
  return (
    <View
      testID="con-barbiere"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: tema.spazio.m,
      }}
    >
      <Testo stile="riga">{`Con ${nome}`}</Testo>
      <AzioneTesto
        titolo="Va bene chiunque"
        onPress={onChiunque}
        aFilo="destra"
        style={{ alignSelf: 'auto' }}
        testID="va-bene-chiunque"
      />
    </View>
  );
}

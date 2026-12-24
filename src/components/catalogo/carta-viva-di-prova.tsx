import { useState } from 'react';
import { View } from 'react-native';

import { CartaViva } from '@/components/carta-fedelta/carta-viva';
import { Pulsante } from '@/components/pulsante';
import { tema } from '@/theme';

/** La carta che si muove: si trascina, si gira, prende un timbro. */
export function CartaVivaDiProva() {
  const [lato, setLato] = useState<'fronte' | 'retro'>('fronte');
  const [timbri, setTimbri] = useState(8);
  const [nuovi, setNuovi] = useState(0);
  return (
    <View style={{ gap: tema.spazio.l, alignItems: 'flex-start' }}>
      <CartaViva
        larghezza={tema.cartaFedelta.larghezza}
        nome="Marco Rossi"
        numero={482}
        timbri={timbri}
        totale={10}
        premio={{ sconto: 20, testo: 'su un prodotto a scelta tra quelli in salone' }}
        lato={lato}
        onGira={setLato}
        nuovi={nuovi}
      />
      <Pulsante
        titolo="Aggiungi un timbro"
        variante="secondario"
        onPress={() => {
          setLato('fronte');
          setNuovi(1);
          setTimbri((n) => (n >= 10 ? 1 : n + 1));
        }}
      />
    </View>
  );
}

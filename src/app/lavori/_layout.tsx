// "I nostri lavori" sta sopra il menu, con la freccia per tornare indietro: elenco e foto intera sono
// una pila, come gli appuntamenti. È pubblica: si guarda anche senza essere entrati. Da 900 punti ha
// la Barra in alto come le schede, con Home attiva (SW-01).
import { Stack } from 'expo-router';

import { areaPrincipale } from '@/lib/navigazione/area-principale';
import { BarraAltaFuoriDalleSchede, useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { SoloCliente } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

// Aperta da un indirizzo, sotto la foto c'è sempre l'elenco.
export const unstable_settings = { anchor: 'index' };

export default function LayoutLavori() {
  const inAlto = useMenuInAlto();
  return (
    <SoloCliente>
      <Stack
        screenLayout={areaPrincipale}
        screenOptions={{
          headerShown: inAlto,
          header: () => <BarraAltaFuoriDalleSchede attiva="index" />,
          contentStyle: { backgroundColor: tema.colori.sfondo },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'I nostri lavori' }} />
        {/* Un doppio tocco su una foto non la apre due volte. */}
        <Stack.Screen name="[id]" dangerouslySingular options={{ title: 'Foto' }} />
      </Stack>
    </SoloCliente>
  );
}

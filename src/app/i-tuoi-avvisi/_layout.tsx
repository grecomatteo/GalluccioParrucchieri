// Gli avvisi del salone stanno sopra il menu, come gli appuntamenti: elenco e dettaglio in una pila.
// Si aprono dalla campanella o da una notifica. Sono del cliente: lo staff va al gestionale.
import { Stack } from 'expo-router';

import { areaPrincipale } from '@/lib/navigazione/area-principale';
import { BarraAltaFuoriDalleSchede, useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { SoloCliente } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

// Aperto da una notifica, sotto il dettaglio c'è sempre l'elenco.
export const unstable_settings = { anchor: 'index' };

export default function LayoutMieiAvvisi() {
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
        <Stack.Screen name="index" options={{ title: 'Novità dal salone' }} />
        <Stack.Screen name="scelte" options={{ title: 'Cosa ricevi' }} />
        <Stack.Screen name="[id]" dangerouslySingular options={{ title: 'Novità dal salone' }} />
      </Stack>
    </SoloCliente>
  );
}

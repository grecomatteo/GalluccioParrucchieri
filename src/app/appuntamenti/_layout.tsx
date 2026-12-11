// Gli appuntamenti stanno sopra il menu, con la freccia per tornare indietro: elenco e dettaglio
// sono una pila. Si aprono dal profilo ("I tuoi appuntamenti") e, dalla PR 11, dalla card in Home.
import { Stack } from 'expo-router';

import { tema } from '@/theme';

export default function LayoutAppuntamenti() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Appuntamenti' }} />
      <Stack.Screen name="[id]" options={{ title: 'Appuntamento' }} />
    </Stack>
  );
}

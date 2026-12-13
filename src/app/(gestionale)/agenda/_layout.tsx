// L'agenda è una pila: dal giorno si apriranno il dettaglio di un appuntamento e il nuovo
// appuntamento (PR 14 e 16 della tappa 3), con la freccia per tornare al giorno.
import { Stack } from 'expo-router';

import { tema } from '@/theme';

export const unstable_settings = { anchor: 'index' };

export default function LayoutAgenda() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Agenda' }} />
    </Stack>
  );
}

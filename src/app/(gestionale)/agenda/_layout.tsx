// L'agenda è una pila: sopra il giorno si aprono il dettaglio di un appuntamento (`[id]`) e, con
// la PR 16 della tappa 3, il nuovo appuntamento.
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
      {/* Il dettaglio è un pannello (o una finestra da 900 punti) sopra l'agenda, che resta visibile
        sotto il velo: la schermata è trasparente e senza animazione, anima il pannello. Un doppio
        tocco su un blocco non apre due volte lo stesso appuntamento. */}
      <Stack.Screen
        name="[id]"
        dangerouslySingular
        options={{
          title: 'Appuntamento',
          presentation: 'transparentModal',
          animation: 'none',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
    </Stack>
  );
}

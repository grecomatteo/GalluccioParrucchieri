// Clienti è una pila: dall'elenco (schermata 30) si aprono la scheda di un cliente (31) e, da lì,
// "Prenota per…". Le pagine hanno la loro testata.
import { Stack } from 'expo-router';

import { tema } from '@/theme';

// Aperta da un indirizzo o da un appuntamento, sotto la scheda c'è comunque l'elenco.
export const unstable_settings = { anchor: 'index' };

export default function LayoutClienti() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Clienti' }} />
      <Stack.Screen name="[id]" dangerouslySingular options={{ title: 'Cliente' }} />
      <Stack.Screen name="prenota" dangerouslySingular options={{ title: 'Nuovo appuntamento' }} />
    </Stack>
  );
}

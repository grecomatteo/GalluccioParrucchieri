// La scheda Prenota è una pila: passo 1 (servizio), passo 2 (barbiere e orario) e la conferma
// (passo 3). Lo stato tra i passi viaggia nei parametri della rotta, solo come identificativi
// (specifica, "Prenotare").
import { Stack } from 'expo-router';

import { tema } from '@/theme';

export default function LayoutPrenota() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Prenota' }} />
      <Stack.Screen name="orario" options={{ title: 'Con chi, quando?' }} />
      {/* Niente gesto indietro: la prenotazione è fatta, si esce con "Fine". */}
      <Stack.Screen
        name="confermato"
        options={{
          title: 'Prenotazione confermata',
          gestureEnabled: false,
          contentStyle: { backgroundColor: tema.colori.oro },
        }}
      />
    </Stack>
  );
}

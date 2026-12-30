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
      <Stack.Screen name="orario" options={{ title: 'Con chi e quando?' }} />
      {/* Il gesto indietro di iPhone resta: il passo 2 è stato sostituito da questa schermata, quindi
          porta al passo 1, mai a un orario già preso. */}
      <Stack.Screen
        name="confermato"
        options={{
          title: 'Prenotazione confermata',
          contentStyle: { backgroundColor: tema.colori.oro },
        }}
      />
    </Stack>
  );
}

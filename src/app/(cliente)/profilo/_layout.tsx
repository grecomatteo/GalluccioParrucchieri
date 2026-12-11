// Il profilo è una pila: dal profilo si aprono i dati personali, con l'intestazione scura e la
// freccia per tornare indietro.
import { Stack } from 'expo-router';

import { tema } from '@/theme';

export default function LayoutProfilo() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Profilo' }} />
      <Stack.Screen
        name="dati"
        options={{
          title: 'I tuoi dati',
          headerShown: true,
          headerTitle: '',
          headerStyle: { backgroundColor: tema.colori.sfondo },
          headerTintColor: tema.colori.testo,
          headerShadowVisible: false,
        }}
      />
    </Stack>
  );
}

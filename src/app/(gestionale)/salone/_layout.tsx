// Salone è una pila: dall'elenco (schermata 35) si aprono "Il mio account" e, con le PR della
// tappa 3 che seguono, servizi, barbieri, orari, contatti, regole e accessi.
import { Stack } from 'expo-router';

import { tema } from '@/theme';

// Aperta da un indirizzo, sotto una pagina di Salone c'è comunque l'elenco: "indietro" torna lì.
export const unstable_settings = { anchor: 'index' };

export default function LayoutSalone() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Salone' }} />
      <Stack.Screen
        name="account"
        // Un doppio tocco sulla riga non apre due schermate uguali.
        dangerouslySingular
        options={{
          title: 'Il mio account',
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

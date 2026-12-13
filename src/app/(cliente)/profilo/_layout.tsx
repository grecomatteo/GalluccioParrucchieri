// Il profilo è una pila: dal profilo si aprono i dati personali e le notifiche, con l'intestazione scura e la
// freccia per tornare indietro.
import { Stack } from 'expo-router';

import { tema } from '@/theme';
import { nessunTitolo } from '@/lib/navigazione/nessun-titolo';

// Aperta da un indirizzo (sul sito, o ricaricando /profilo/dati), sotto la pagina c'è
// comunque il profilo: "indietro" e "Salva" tornano lì e non alla Home.
export const unstable_settings = { initialRouteName: 'index' };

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
          headerTitle: nessunTitolo,
          headerStyle: { backgroundColor: tema.colori.sfondo },
          headerTintColor: tema.colori.testo,
          headerShadowVisible: false,
        }}
      />
      <Stack.Screen
        name="notifiche"
        // Un doppio tocco sulla riga "Notifiche" non apre due schermate uguali.
        dangerouslySingular
        options={{
          title: 'Notifiche',
          headerShown: true,
          headerTitle: nessunTitolo,
          headerStyle: { backgroundColor: tema.colori.sfondo },
          headerTintColor: tema.colori.testo,
          headerShadowVisible: false,
        }}
      />
    </Stack>
  );
}

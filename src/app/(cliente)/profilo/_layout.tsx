// Il profilo è una pila: dal profilo si aprono i dati personali e le notifiche, con l'intestazione scura e la
// freccia per tornare indietro.
import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { PulsanteIndietro } from '@/components/testata';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { nessunTitolo } from '@/lib/navigazione/nessun-titolo';
import { tema } from '@/theme';

// Intestazione scura delle sottopagine. Sul sito la freccia di React Navigation ha un'area di
// 30 punti: al suo posto la nostra, di 44 (report di prova 0.2.0, P7). Sul telefono resta quella
// di sistema, già della misura giusta e con il gesto indietro.
const intestazione = {
  headerShown: true,
  headerTitle: nessunTitolo,
  headerStyle: { backgroundColor: tema.colori.sfondo },
  headerTintColor: tema.colori.testo,
  headerShadowVisible: false,
  ...(Platform.OS === 'web'
    ? {
        headerLeft: () => (
          // Sotto c'è sempre il profilo (initialRouteName): "indietro" torna lì.
          <PulsanteIndietro onPress={() => tornaIndietro('/profilo')} rientro={false} />
        ),
      }
    : {}),
} as const;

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
      <Stack.Screen name="dati" options={{ ...intestazione, title: 'I tuoi dati' }} />
      <Stack.Screen
        name="notifiche"
        // Un doppio tocco sulla riga "Notifiche" non apre due schermate uguali.
        dangerouslySingular
        options={{ ...intestazione, title: 'Notifiche' }}
      />
    </Stack>
  );
}

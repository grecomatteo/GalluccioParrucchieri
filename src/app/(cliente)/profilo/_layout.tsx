// Il profilo è una pila: dal profilo si aprono i dati personali e le notifiche, con la testata e la
// freccia per tornare indietro.
import { Stack } from 'expo-router';

import { IntestazionePagina } from '@/components/testata/intestazione';
import { tema } from '@/theme';

// Sotto c'è sempre il profilo (anchor): "indietro" torna lì.
const intestazione = {
  headerShown: true,
  header: () => <IntestazionePagina etichetta="Profilo" altrimenti="/profilo" />,
} as const;

// Aperta da un indirizzo (sul sito, o ricaricando /profilo/dati), sotto la pagina c'è
// comunque il profilo: "indietro" e "Salva" tornano lì e non alla Home.
export const unstable_settings = { anchor: 'index' };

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

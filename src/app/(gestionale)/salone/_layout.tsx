// Salone è una pila: dall'elenco (schermata 35) si aprono "Il mio account" e, con le PR della
// tappa 3 che seguono, servizi, barbieri, orari, contatti, regole e accessi.
import { Stack } from 'expo-router';

import { tema } from '@/theme';

// Aperta da un indirizzo, sotto una pagina di Salone c'è comunque l'elenco: "indietro" torna lì.
export const unstable_settings = { anchor: 'index' };

/**
 * Le pagine sotto l'elenco: la freccia "indietro" in alto, senza titolo (lo ha la pagina), e un
 * doppio tocco sulla riga non apre due schermate uguali.
 */
function sottopagina(title: string) {
  return {
    dangerouslySingular: true,
    options: {
      title,
      headerShown: true,
      headerTitle: '',
      headerStyle: { backgroundColor: tema.colori.sfondo },
      headerTintColor: tema.colori.testo,
      headerShadowVisible: false,
    },
  } as const;
}

export default function LayoutSalone() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Salone' }} />
      <Stack.Screen name="account" {...sottopagina('Il mio account')} />
      <Stack.Screen name="contatti" {...sottopagina('Contatti e mappa')} />
      <Stack.Screen name="regole" {...sottopagina('Regole delle prenotazioni')} />
      <Stack.Screen name="servizi/index" {...sottopagina('Servizi e prezzi')} />
      <Stack.Screen name="servizi/nuovo" {...sottopagina('Nuovo servizio')} />
      <Stack.Screen name="servizi/[id]" {...sottopagina('Servizio')} />
    </Stack>
  );
}

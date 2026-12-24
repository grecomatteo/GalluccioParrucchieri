// L'agenda è una pila: sopra il giorno si aprono il dettaglio di un appuntamento (`[id]`) e il
// nuovo appuntamento (`nuovo`). Il tempo reale sta qui e non nella schermata del
// giorno: sotto il dettaglio il giorno non è "a fuoco", e chiudere il canale a ogni dettaglio
// aperto vorrebbe dire uscire e rientrare (e rileggere l'agenda) a ogni tocco, e un dettaglio che
// non si aggiorna mentre lo si guarda. Qui resta acceso finché la scheda Agenda è in primo piano.
import { Stack, useIsFocused } from 'expo-router';

import { useAgendaInTempoReale } from '@/lib/gestionale';
import { tema } from '@/theme';

export const unstable_settings = { anchor: 'index' };

export default function LayoutAgenda() {
  useAgendaInTempoReale(useIsFocused());
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Agenda' }} />
      {/* Il nuovo appuntamento è una pagina intera, con la sua testata (freccia e nome). */}
      <Stack.Screen name="nuovo" dangerouslySingular options={{ title: 'Nuovo appuntamento' }} />
      <Stack.Screen name="fine-giornata" dangerouslySingular options={{ title: 'Fine giornata' }} />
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

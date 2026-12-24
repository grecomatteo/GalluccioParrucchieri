// Salone è una pila: dall'elenco (schermata 35) si aprono "Il mio account" e, con le PR della
// tappa 3 che seguono, servizi, barbieri, orari, chiusure, contatti, regole e accessi.
import { Stack } from 'expo-router';

import { IntestazionePagina } from '@/components/testata/intestazione';
import { tema } from '@/theme';

// Aperta da un indirizzo, sotto una pagina di Salone c'è comunque l'elenco: "indietro" torna lì.
export const unstable_settings = { anchor: 'index' };

/**
 * Le pagine sotto l'elenco: in alto la freccia "indietro" e il nome della pagina `sopra`, e un
 * doppio tocco sulla riga non apre due schermate uguali.
 */
type Singola = boolean | ((nome: string, parametri: Record<string, unknown>) => string | undefined);

function sottopagina(title: string, sopra = 'Salone', singola: Singola = true) {
  return {
    dangerouslySingular: singola,
    options: {
      title,
      headerShown: true,
      header: () => (
        <IntestazionePagina
          etichetta={sopra}
          altrimenti="/salone"
          gestionale
          larghezza={tema.larghezza.lettura - tema.spazio.margineSchermata * 2}
        />
      ),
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
      <Stack.Screen name="carta" {...sottopagina('Carta fedeltà')} />
      <Stack.Screen name="servizi/index" {...sottopagina('Servizi e prezzi')} />
      <Stack.Screen name="servizi/nuovo" {...sottopagina('Nuovo servizio', 'Servizi e prezzi')} />
      <Stack.Screen name="servizi/[id]" {...sottopagina('Servizio', 'Servizi e prezzi')} />
      <Stack.Screen name="barbieri/index" {...sottopagina('Barbieri')} />
      <Stack.Screen name="barbieri/nuovo" {...sottopagina('Nuovo barbiere', 'Barbieri')} />
      <Stack.Screen name="barbieri/[id]" {...sottopagina('Barbiere', 'Barbieri')} />
      <Stack.Screen name="orari/index" {...sottopagina('Orari')} />
      <Stack.Screen name="orari/settimana" {...sottopagina('Cambia l’orario', 'Orari')} />
      <Stack.Screen name="orari/periodo" {...sottopagina('Periodo', 'Orari')} />
      <Stack.Screen name="chiusure/index" {...sottopagina('Chiusure')} />
      <Stack.Screen name="chiusure/nuova" {...sottopagina('Nuova chiusura', 'Chiusure')} />
      <Stack.Screen name="chiusure/[id]" {...sottopagina('Chiusura', 'Chiusure')} />
      <Stack.Screen name="accessi" {...sottopagina('Chi può entrare')} />
      <Stack.Screen name="avvisi" {...sottopagina('Avvisi su Telegram')} />
      {/* Una pagina per persona: da "Collegata a Dario" si apre una pagina nuova, non quella di
          prima con i valori scelti per un altro. Il doppio tocco sulla stessa persona resta una. */}
      <Stack.Screen
        name="persona"
        {...sottopagina('Accesso di una persona', 'Chi può entrare', (_nome, parametri) => {
          const utente = parametri.utente;
          return `persona-${typeof utente === 'string' && utente ? utente : 'nuova'}`;
        })}
      />
    </Stack>
  );
}

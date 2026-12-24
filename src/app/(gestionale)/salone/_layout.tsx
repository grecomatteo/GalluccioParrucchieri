// Salone è una pila: dall'elenco (schermata 35) si aprono "Il mio account" e, con le PR della
// tappa 3 che seguono, servizi, barbieri, orari, chiusure, contatti, regole e accessi.
import { router, Stack } from 'expo-router';
import { Platform } from 'react-native';

import { PulsanteIndietro } from '@/components/testata';
import { nessunTitolo } from '@/lib/navigazione/nessun-titolo';
import { tema } from '@/theme';

// Aperta da un indirizzo, sotto una pagina di Salone c'è comunque l'elenco: "indietro" torna lì.
export const unstable_settings = { anchor: 'index' };

/** Sotto c'è sempre l'elenco (anchor); aperta da sola, senza niente dietro, si va lì. */
function tornaAlSalone() {
  if (router.canGoBack()) router.back();
  else router.replace('/salone');
}

// Sul sito la freccia di React Navigation ha un'area di 30 punti: al suo posto la nostra, di 44
// (DESIGN.md, aree toccabili; come nel profilo). Sul telefono resta quella di sistema, già della
// misura giusta e con il gesto indietro.
const frecciaSulSito =
  Platform.OS === 'web'
    ? { headerLeft: () => <PulsanteIndietro onPress={tornaAlSalone} rientro={false} /> }
    : {};

/**
 * Le pagine sotto l'elenco: la freccia "indietro" in alto, senza titolo (lo ha la pagina), e un
 * doppio tocco sulla riga non apre due schermate uguali.
 */
type Singola = boolean | ((nome: string, parametri: Record<string, unknown>) => string | undefined);

function sottopagina(title: string, singola: Singola = true) {
  return {
    dangerouslySingular: singola,
    options: {
      title,
      headerShown: true,
      headerTitle: nessunTitolo,
      headerStyle: { backgroundColor: tema.colori.sfondo },
      headerTintColor: tema.colori.testo,
      headerShadowVisible: false,
      ...frecciaSulSito,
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
      <Stack.Screen name="servizi/nuovo" {...sottopagina('Nuovo servizio')} />
      <Stack.Screen name="servizi/[id]" {...sottopagina('Servizio')} />
      <Stack.Screen name="barbieri/index" {...sottopagina('Barbieri')} />
      <Stack.Screen name="barbieri/nuovo" {...sottopagina('Nuovo barbiere')} />
      <Stack.Screen name="barbieri/[id]" {...sottopagina('Barbiere')} />
      <Stack.Screen name="orari/index" {...sottopagina('Orari')} />
      <Stack.Screen name="orari/settimana" {...sottopagina('Cambia l’orario')} />
      <Stack.Screen name="orari/periodo" {...sottopagina('Periodo')} />
      <Stack.Screen name="chiusure/index" {...sottopagina('Chiusure')} />
      <Stack.Screen name="chiusure/nuova" {...sottopagina('Nuova chiusura')} />
      <Stack.Screen name="chiusure/[id]" {...sottopagina('Chiusura')} />
      <Stack.Screen name="accessi" {...sottopagina('Chi può entrare')} />
      <Stack.Screen name="avvisi" {...sottopagina('Avvisi su Telegram')} />
      {/* Una pagina per persona: da "Collegata a Dario" si apre una pagina nuova, non quella di
          prima con i valori scelti per un altro. Il doppio tocco sulla stessa persona resta una. */}
      <Stack.Screen
        name="persona"
        {...sottopagina('Accesso di una persona', (_nome, parametri) => {
          const utente = parametri.utente;
          return `persona-${typeof utente === 'string' && utente ? utente : 'nuova'}`;
        })}
      />
    </Stack>
  );
}

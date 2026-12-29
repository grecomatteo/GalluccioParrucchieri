// Salone è una pila: dall'elenco (schermata 35) si aprono "Il mio account" e, con le PR della
// tappa 3 che seguono, servizi, barbieri, orari, chiusure, contatti, regole e accessi.
import { router, Stack, type Href, type NativeStackHeaderProps } from 'expo-router';

import { IntestazionePagina } from '@/components/testata/intestazione';
import { tema } from '@/theme';

// Aperta da un indirizzo, sotto una pagina di Salone c'è comunque l'elenco: "indietro" torna lì.
export const unstable_settings = { anchor: 'index' };

type Singola = boolean | ((nome: string, parametri: Record<string, unknown>) => string | undefined);

const nomeSalone = 'Salone';

/** La pagina da cui si apre di solito, quando non è l'elenco di Salone. */
type Sopra = { titolo: string; rotta: Href };

const servizi: Sopra = { titolo: 'Servizi e prezzi', rotta: '/salone/servizi' };
const barbieri: Sopra = { titolo: 'Barbieri', rotta: '/salone/barbieri' };
const orari: Sopra = { titolo: 'Orari', rotta: '/salone/orari' };
const chiusure: Sopra = { titolo: 'Chiusure', rotta: '/salone/chiusure' };
const foto: Sopra = { titolo: 'Foto dei lavori', rotta: '/salone/foto' };
const vetrina: Sopra = { titolo: 'Vetrina', rotta: '/salone/vetrina' };
const account: Sopra = { titolo: 'Il mio account', rotta: '/salone/account' };
const codice: Sopra = { titolo: 'Codice di accesso', rotta: '/salone/codice' };
const accessi: Sopra = { titolo: 'Chi può entrare', rotta: '/salone/accessi' };

/**
 * Le pagine sotto l'elenco: in alto la freccia "indietro" e il nome della pagina da cui si arriva,
 * e un doppio tocco sulla riga non apre due schermate uguali.
 */
function sottopagina(title: string, sopra?: Sopra, singola: Singola = true) {
  return {
    dangerouslySingular: singola,
    options: {
      title,
      headerShown: true,
      header: (testata: NativeStackHeaderProps) => <TestataSalone {...testata} sopra={sopra} />,
    },
  };
}

function TestataSalone({ back, sopra }: NativeStackHeaderProps & { sopra?: Sopra }) {
  const prima = back?.title ?? nomeSalone;
  // Aperta da un indirizzo, sotto c'è l'elenco di Salone e manca la pagina di mezzo ("Servizi e
  // prezzi"): la freccia va comunque lì, come quando ci si arriva da dentro.
  const mancaQuellaSopra = sopra !== undefined && prima === nomeSalone;
  return (
    <IntestazionePagina
      etichetta={mancaQuellaSopra ? sopra.titolo : prima}
      altrimenti="/salone"
      onIndietro={mancaQuellaSopra ? () => router.replace(sopra.rotta) : undefined}
      gestionale
      larghezza={tema.larghezza.lettura - tema.spazio.margineSchermata * 2}
    />
  );
}

export default function LayoutSalone() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: nomeSalone }} />
      <Stack.Screen name="account" {...sottopagina('Il mio account')} />
      <Stack.Screen name="contatti" {...sottopagina('Contatti e mappa')} />
      <Stack.Screen name="regole" {...sottopagina('Regole delle prenotazioni')} />
      <Stack.Screen name="carta" {...sottopagina('Carta fedeltà')} />
      <Stack.Screen name="foto/index" {...sottopagina('Foto dei lavori')} />
      <Stack.Screen name="foto/nuova" {...sottopagina('Nuova foto', foto)} />
      <Stack.Screen name="foto/tipi" {...sottopagina('Tipi di taglio', foto)} />
      <Stack.Screen name="foto/[id]" {...sottopagina('Foto', foto)} />
      <Stack.Screen name="vetrina/index" {...sottopagina('Vetrina')} />
      <Stack.Screen name="vetrina/nuovo" {...sottopagina('Nuovo prodotto', vetrina)} />
      <Stack.Screen name="vetrina/ordine" {...sottopagina('Ordine della vetrina', vetrina)} />
      <Stack.Screen name="vetrina/reparti" {...sottopagina('Reparti', vetrina)} />
      <Stack.Screen name="vetrina/[id]" {...sottopagina('Prodotto', vetrina)} />
      <Stack.Screen name="numeri" {...sottopagina('Numeri del salone')} />
      <Stack.Screen name="calendari" {...sottopagina('Calendari collegati')} />
      <Stack.Screen name="servizi/index" {...sottopagina('Servizi e prezzi')} />
      <Stack.Screen name="servizi/nuovo" {...sottopagina('Nuovo servizio', servizi)} />
      <Stack.Screen name="servizi/[id]" {...sottopagina('Servizio', servizi)} />
      <Stack.Screen name="barbieri/index" {...sottopagina('Barbieri')} />
      <Stack.Screen name="barbieri/nuovo" {...sottopagina('Nuovo barbiere', barbieri)} />
      <Stack.Screen name="barbieri/[id]" {...sottopagina('Barbiere', barbieri)} />
      <Stack.Screen name="orari/index" {...sottopagina('Orari')} />
      <Stack.Screen name="orari/settimana" {...sottopagina('Cambia l’orario', orari)} />
      <Stack.Screen name="orari/periodo" {...sottopagina('Periodo', orari)} />
      <Stack.Screen name="chiusure/index" {...sottopagina('Chiusure')} />
      <Stack.Screen name="chiusure/nuova" {...sottopagina('Nuova chiusura', chiusure)} />
      <Stack.Screen name="chiusure/[id]" {...sottopagina('Chiusura', chiusure)} />
      <Stack.Screen name="accessi" {...sottopagina('Chi può entrare')} />
      <Stack.Screen name="codice/index" {...sottopagina('Codice di accesso', account)} />
      <Stack.Screen name="codice/nuovo" {...sottopagina('Collega un telefono', codice)} />
      <Stack.Screen name="avvisi" {...sottopagina('Avvisi su Telegram')} />
      {/* Una pagina per persona: da "Collegata a Dario" si apre una pagina nuova, non quella di
          prima con i valori scelti per un altro. Il doppio tocco sulla stessa persona resta una. */}
      <Stack.Screen
        name="persona"
        {...sottopagina('Accesso di una persona', accessi, (_nome, parametri) => {
          const utente = parametri.utente;
          return `persona-${typeof utente === 'string' && utente ? utente : 'nuova'}`;
        })}
      />
    </Stack>
  );
}

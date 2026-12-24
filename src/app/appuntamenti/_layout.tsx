// Gli appuntamenti stanno sopra il menu, con la freccia per tornare indietro: elenco e dettaglio
// sono una pila. Si aprono dal profilo ("I tuoi appuntamenti") e, dalla PR 11, dalla card in Home.
// Da 900 punti hanno la Barra in alto come le schede (SW-01), con Profilo attivo. Sono del
// cliente: lo staff che apre un indirizzo o una notifica di qui va al gestionale.
import { Stack } from 'expo-router';

import { areaPrincipale } from '@/lib/navigazione/area-principale';
import { BarraAltaFuoriDalleSchede, useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { SoloCliente } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

// Aperto da un collegamento (notifica, indirizzo), sotto il dettaglio c'è sempre l'elenco: il tasto
// indietro di Android e il gesto di iPhone non chiudono l'app.
export const unstable_settings = { anchor: 'index' };

export default function LayoutAppuntamenti() {
  const inAlto = useMenuInAlto();
  return (
    <SoloCliente>
      <Stack
        screenLayout={areaPrincipale}
        screenOptions={{
          headerShown: inAlto,
          header: () => <BarraAltaFuoriDalleSchede attiva="profilo" />,
          contentStyle: { backgroundColor: tema.colori.sfondo },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Appuntamenti' }} />
        {/* Un doppio tocco su una riga non apre due volte lo stesso appuntamento (stesso id, una sola
          schermata nella pila). */}
        <Stack.Screen name="[id]" dangerouslySingular options={{ title: 'Appuntamento' }} />
        {/* Spostare: il passo 2 da solo, poi la conferma oro al suo posto (come per Prenota). */}
        {/* Una per appuntamento (stesso id, una sola): lo spostamento di un altro appuntamento, aperto
          dal pannello "Vedi l'appuntamento", è una schermata nuova sopra, non questa riusata. */}
        <Stack.Screen
          name="sposta"
          dangerouslySingular={(_, params) =>
            typeof params.id === 'string' ? params.id : undefined
          }
          options={{ title: 'Sposta l’appuntamento' }}
        />
        <Stack.Screen
          name="spostato"
          options={{
            title: 'Spostamento confermato',
            contentStyle: { backgroundColor: tema.colori.oro },
          }}
        />
      </Stack>
    </SoloCliente>
  );
}

// Avvisi è una pila: dall'elenco (schermata 33) si apre un avviso (34). Li gestisce solo il
// proprietario: un barbiere che apre un indirizzo di questa scheda va all'agenda.
import { Redirect, Stack } from 'expo-router';

import { IntestazionePagina } from '@/components/testata/intestazione';
import { useRuolo } from '@/lib/ruolo';
import { inizioGestionale } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

// Aperta da un indirizzo, sotto un avviso c'è comunque l'elenco: "indietro" torna lì.
export const unstable_settings = { anchor: 'index' };

export default function LayoutAvvisi() {
  const ruolo = useRuolo();
  if (ruolo.stato === 'staff' && !ruolo.ruolo.proprietario) {
    return <Redirect href={inizioGestionale} />;
  }
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tema.colori.sfondo },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Avvisi' }} />
      {['pronti/[tipo]', 'nuovo', '[id]'].map((name) => (
        <Stack.Screen
          key={name}
          name={name}
          dangerouslySingular
          options={{
            title: name === 'nuovo' ? 'Nuovo avviso' : 'Avviso',
            headerShown: true,
            header: () => (
              <IntestazionePagina
                etichetta="Avvisi"
                altrimenti="/avvisi"
                gestionale
                larghezza={tema.larghezza.lettura - tema.spazio.margineSchermata * 2}
              />
            ),
          }}
        />
      ))}
    </Stack>
  );
}

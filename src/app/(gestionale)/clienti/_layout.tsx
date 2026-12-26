// Clienti è una pila: dall'elenco (schermata 30) si aprono la scheda di un cliente (31) e, da lì,
// "Prenota per…". Dove c'è posto per due colonne (`colonneClienti`) l'elenco resta a sinistra, con la ricerca e lo scorrimento di prima,
// e la pila sta a destra; il cliente scelto è quello dell'indirizzo.
import { router, Stack, useIsFocused, usePathname } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';

import { ColonneClienti, ElencoClienti, useCalcoloColonne } from '@/components/clienti';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { tema } from '@/theme';

// Aperta da un indirizzo o da un appuntamento, sotto la scheda c'è comunque l'elenco.
export const unstable_settings = { anchor: 'index' };

export default function LayoutClienti() {
  const { colonne, onLayout } = useCalcoloColonne();
  const attiva = useIsFocused();
  const percorso = usePathname();
  const scelto = parametroUuid(percorso.split('/')[2]);
  const inUnaPagina = percorso !== '/clienti';
  // Da un cliente all'altro si cambia pagina, non se ne impilano venti.
  const apri = useCallback(
    (id: string) => {
      const scheda = { pathname: '/clienti/[id]', params: { id } } as const;
      if (inUnaPagina) router.replace(scheda);
      else router.push(scheda);
    },
    [inUnaPagina],
  );
  const leggiQr = useCallback(() => {
    if (inUnaPagina) router.replace('/clienti/leggi-qr');
    else router.push('/clienti/leggi-qr');
  }, [inUnaPagina]);
  return (
    <View
      testID="colonne-clienti"
      onLayout={onLayout}
      style={{ flex: 1, flexDirection: 'row', backgroundColor: tema.colori.sfondo }}
    >
      {colonne ? (
        <View
          style={{
            width: colonne.elenco,
            borderRightWidth: 1,
            borderRightColor: tema.colori.bordo,
          }}
        >
          <ElencoClienti attiva={attiva} scelto={scelto} onApri={apri} onLeggiQr={leggiQr} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <ColonneClienti value={colonne}>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: tema.colori.sfondo },
            }}
          >
            <Stack.Screen name="index" options={{ title: 'Clienti' }} />
            <Stack.Screen name="[id]" dangerouslySingular options={{ title: 'Cliente' }} />
            <Stack.Screen name="leggi-qr" dangerouslySingular options={{ title: 'Leggi il QR' }} />
            <Stack.Screen
              name="collega"
              dangerouslySingular
              options={{ title: 'Collega un cliente' }}
            />
            <Stack.Screen
              name="prenota"
              dangerouslySingular
              options={{ title: 'Nuovo appuntamento' }}
            />
          </Stack>
        </ColonneClienti>
      </View>
    </View>
  );
}

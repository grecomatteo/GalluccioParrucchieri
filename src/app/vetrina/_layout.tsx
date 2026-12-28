// La vetrina sta sopra il menu come "I nostri lavori", con la freccia per tornare indietro. È
// pubblica. Da 900 punti ha la Barra in alto come le schede, con Home attiva (SW-01).
import { Stack } from 'expo-router';

import { areaPrincipale } from '@/lib/navigazione/area-principale';
import { BarraAltaFuoriDalleSchede, useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { SoloCliente } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

export default function LayoutVetrina() {
  const inAlto = useMenuInAlto();
  return (
    <SoloCliente>
      <Stack
        screenLayout={areaPrincipale}
        screenOptions={{
          headerShown: inAlto,
          header: () => <BarraAltaFuoriDalleSchede attiva="index" />,
          contentStyle: { backgroundColor: tema.colori.sfondo },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'In vetrina' }} />
      </Stack>
    </SoloCliente>
  );
}

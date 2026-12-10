// Schede del cliente con la Barra del menu: Home, Prenota, Carta, Profilo.
// Il cambio di scheda non ha animazioni (DESIGN.md, "Movimento"). Da 900 punti il menu sta in
// alto (SW-01), sotto galleggia in basso sopra il contenuto.
import { Tabs } from 'expo-router/js-tabs';

import { usePrecaricaProvider } from '@/lib/accesso/provider';
import { MenuCliente, useMenuInAlto } from '@/lib/navigazione/menu-cliente';

export default function LayoutCliente() {
  const inAlto = useMenuInAlto();
  usePrecaricaProvider();
  return (
    <Tabs
      tabBar={(props) => <MenuCliente {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarPosition: inAlto ? 'top' : 'bottom',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="prenota" options={{ title: 'Prenota' }} />
      <Tabs.Screen name="carta" options={{ title: 'Carta' }} />
      <Tabs.Screen name="profilo" options={{ title: 'Profilo' }} />
    </Tabs>
  );
}

// Schede del cliente con la Barra del menu: Home, Prenota, Carta, Profilo.
// Il cambio di scheda non ha animazioni (DESIGN.md, "Movimento").
import { Tabs } from 'expo-router/js-tabs';

import { MenuCliente } from '@/lib/navigazione/menu-cliente';

export default function LayoutCliente() {
  return (
    <Tabs
      tabBar={(props) => <MenuCliente {...props} />}
      screenOptions={{ headerShown: false, animation: 'none' }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="prenota" options={{ title: 'Prenota' }} />
      <Tabs.Screen name="carta" options={{ title: 'Carta' }} />
      <Tabs.Screen name="profilo" options={{ title: 'Profilo' }} />
    </Tabs>
  );
}

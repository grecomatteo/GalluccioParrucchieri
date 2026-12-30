// Il gestionale: lo vede solo chi ha un ruolo (proprietario, o barbiere con la scheda attiva). Il
// ruolo lo dice il database (src/lib/ruolo); chi non lo ha va alla Home. Schede con la Barra del
// menu sotto i 900 punti e la Barra laterale da 900 (src/lib/navigazione/menu-gestionale.tsx).
// Il cambio di scheda non ha animazioni (DESIGN.md, "Movimento").
import { Tabs } from 'expo-router/js-tabs';
import { View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { schedaSottoIlMenu } from '@/lib/navigazione/area-principale';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { MenuGestionale, useBarraLaterale } from '@/lib/navigazione/menu-gestionale';
import { SoloStaff } from '@/lib/ruolo/guardie';
import { tema } from '@/theme';

export default function LayoutGestionale() {
  const laterale = useBarraLaterale();
  return (
    <SoloStaff
      attesa={<AttesaGestionale />}
      errore={(riprova) => (
        <ColonnaGestionale centrata>
          <ErroreSezione onRiprova={riprova} testID="errore-ruolo" />
        </ColonnaGestionale>
      )}
    >
      {() => (
        <Tabs
          screenLayout={schedaSottoIlMenu}
          tabBar={(props) => <MenuGestionale {...props} />}
          screenOptions={{
            headerShown: false,
            animation: 'none',
            tabBarPosition: laterale ? 'left' : 'bottom',
          }}
        >
          <Tabs.Screen name="agenda" options={{ title: 'Agenda' }} />
          <Tabs.Screen name="clienti" options={{ title: 'Clienti' }} />
          <Tabs.Screen name="avvisi" options={{ title: 'Avvisi' }} />
          <Tabs.Screen name="salone" options={{ title: 'Salone' }} />
        </Tabs>
      )}
    </SoloStaff>
  );
}

/** Mentre si legge il ruolo: la sagoma di un titolo e di qualche riga. */
function AttesaGestionale() {
  return (
    // Con lo zoom del browser al 400% la sagoma scorre: la zona si raggiunge con Tab (WCAG 2.1.1).
    <ColonnaGestionale soloTesto>
      <GruppoSkeleton etichetta="Caricamento del gestionale">
        <View style={{ gap: tema.spazio.s }} testID="attesa-gestionale">
          <Skeleton larghezza="30%" altezza={tema.spazio.s} />
          <Skeleton larghezza="70%" altezza={tema.spazio.xxl} />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </ColonnaGestionale>
  );
}

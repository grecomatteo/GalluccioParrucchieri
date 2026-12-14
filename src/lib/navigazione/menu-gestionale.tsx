// Menu del gestionale collegato alle schede di (gestionale). Sotto i 900 punti è la Barra del menu
// in basso, come per il cliente; da 900 punti la Barra laterale delle schermate 22 – 23, con il
// mini calendario del mese. Il proprietario ha Agenda, Clienti, Avvisi e Salone; il barbiere non
// ha Avvisi (specifica della tappa 3, "Il gestionale nell'app").
import { router, useGlobalSearchParams } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraLaterale } from '@/components/barra-laterale';
import { BarraMenu, type VoceMenu } from '@/components/barra-menu';
import { Logo } from '@/components/logo';
import { MiniCalendario, type DataCalendario, type Mese } from '@/components/mini-calendario';
import { leggiData, testoData } from '@/components/mini-calendario/mese';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { sfumaturaVelo, VeloInFondo } from '@/components/zona-sicura';
import { adessoServer } from '@/lib/orologio';
import { nessunRuolo, useRuolo, type Ruolo } from '@/lib/ruolo';
import { partiNelFuso, useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { useMenuInAlto } from './menu-cliente';

export type SchedaGestionale = 'agenda' | 'clienti' | 'avvisi' | 'salone';

const tutteLeVoci = [
  { chiave: 'agenda', nome: 'Agenda', icona: 'data' },
  { chiave: 'clienti', nome: 'Clienti', icona: 'clienti' },
  { chiave: 'avvisi', nome: 'Avvisi', icona: 'avvisi' },
  { chiave: 'salone', nome: 'Salone', icona: 'salone' },
] as const satisfies readonly VoceMenu<SchedaGestionale>[];

/** Le voci del menu per un ruolo: gli avvisi ai clienti li manda solo il proprietario. */
export function vociGestionale(ruolo: Ruolo): readonly VoceMenu<SchedaGestionale>[] {
  return ruolo.proprietario ? tutteLeVoci : tutteLeVoci.filter((v) => v.chiave !== 'avvisi');
}

/** Da 900 punti la barra laterale, sotto la barra in basso: la stessa soglia del cliente. */
export const useBarraLaterale = useMenuInAlto;

export function MenuGestionale({ state, navigateToTab, insets }: BottomTabBarProps) {
  const ruolo = useRuolo();
  const laterale = useBarraLaterale();
  const { bottom } = useSafeAreaInsets();
  const attiva = (state.routes[state.index]?.name ?? 'agenda') as SchedaGestionale;
  // Il menu si disegna solo dentro la guardia dello staff: il ruolo c'è già.
  const voci = vociGestionale(ruolo.stato === 'staff' ? ruolo.ruolo : nessunRuolo);

  function seleziona(scheda: SchedaGestionale) {
    const rotta = state.routes.find((voce) => voce.name === scheda);
    if (rotta && scheda !== attiva) navigateToTab(rotta.key);
  }

  if (laterale) {
    return (
      <BarraLaterale
        voci={voci}
        attiva={attiva}
        onSeleziona={seleziona}
        margini={{ top: insets.top, bottom: insets.bottom, left: insets.left }}
        marchio={<Logo posto="barraLaterale" />}
      >
        <CalendarioLaterale />
      </BarraLaterale>
    );
  }

  // Il velo copre il contenuto tra il menu e il bordo, e ai suoi lati (src/components/zona-sicura).
  const metaMenu = tema.misura.barraMenu / 2;
  const dalBordo = Math.max(bottom, tema.spazio.m);
  return (
    <>
      <VeloInFondo pieno={dalBordo + metaMenu} sfumato={metaMenu + sfumaturaVelo} />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: dalBordo,
          alignItems: 'center',
          paddingHorizontal: tema.spazio.margineSchermata,
        }}
      >
        <BarraMenu
          voci={voci}
          attiva={attiva}
          onSeleziona={seleziona}
          style={{ width: '100%', maxWidth: tema.larghezza.menuInBasso }}
        />
      </View>
    </>
  );
}

/**
 * Il mini calendario: oggi nel fuso del salone (anche da un computer in un altro fuso), il giorno
 * scelto è quello dell'agenda aperta. Toccando un giorno l'agenda si apre su quel giorno.
 */
function CalendarioLaterale() {
  const salone = useSalone();
  const { giorno, vista, barbiere } = useGlobalSearchParams<{
    giorno?: string;
    vista?: string;
    barbiere?: string;
  }>();
  const fuso = salone.data?.fuso;
  const oggi = fuso ? oggiNelFuso(fuso) : null;
  // Il mese scelto con le frecce vale finché non cambia il giorno dell'agenda: un giorno nuovo
  // (dal calendario o dall'agenda) riporta il calendario sul suo mese.
  const [sfogliato, setSfogliato] = useState<{ perGiorno: string | undefined; mese: Mese } | null>(
    null,
  );

  // Senza il salone (rete assente al primo avvio) il calendario non c'è: l'agenda resta usabile.
  if (salone.isError && !fuso) return null;
  if (!fuso) {
    return (
      <GruppoSkeleton etichetta="Caricamento del calendario">
        <Skeleton altezza={tema.larghezza.barraLaterale} raggio="card" />
      </GruppoSkeleton>
    );
  }
  if (!oggi) return null;
  const scelto = leggiData(giorno) ?? oggi;
  const mese =
    sfogliato && sfogliato.perGiorno === giorno
      ? sfogliato.mese
      : { anno: scelto.anno, mese: scelto.mese };
  return (
    <MiniCalendario
      testID="mini-calendario"
      mese={mese}
      oggi={oggi}
      selezionato={scelto}
      onCambiaMese={(nuovo) => setSfogliato({ perGiorno: giorno, mese: nuovo })}
      onSeleziona={(data) =>
        // La vista e il barbiere scelti restano: dalla settimana si apre la settimana di quel giorno.
        router.navigate({
          pathname: '/agenda',
          params: {
            giorno: testoData(data),
            ...(vista ? { vista } : {}),
            ...(barbiere ? { barbiere } : {}),
          },
        })
      }
    />
  );
}

function oggiNelFuso(fuso: string): DataCalendario | null {
  try {
    const { anno, mese, giorno } = partiNelFuso(adessoServer(), fuso);
    return { anno, mese, giorno };
  } catch {
    return null;
  }
}

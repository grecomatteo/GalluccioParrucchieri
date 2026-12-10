// Menu del cliente: la Barra del menu del design system collegata alle schede di (cliente).
// Prenota, Carta e Profilo chiedono l'accesso: le voci restano visibili e, per chi non è entrato,
// portano al benvenuto ricordando da dove si veniva (src/lib/ritorno.ts).
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraMenu, type VoceMenu } from '@/components/barra-menu';
import { ricordaRitorno, type ChiaveRitorno } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';
import { tema } from '@/theme';

export type SchedaCliente = 'index' | ChiaveRitorno;

export const vociMenuCliente = [
  { chiave: 'index', nome: 'Home', icona: 'home' },
  { chiave: 'prenota', nome: 'Prenota', icona: 'prenota' },
  { chiave: 'carta', nome: 'Carta', icona: 'carta' },
  { chiave: 'profilo', nome: 'Profilo', icona: 'profilo' },
] as const satisfies readonly VoceMenu<SchedaCliente>[];

function richiedeAccesso(scheda: SchedaCliente): scheda is ChiaveRitorno {
  return scheda !== 'index';
}

/** Spazio da lasciare in fondo alle schermate del cliente perché il menu non copra il contenuto. */
export function useSpazioSottoIlMenu(): number {
  const { bottom } = useSafeAreaInsets();
  return tema.misura.barraMenu + distanzaDalBordo(bottom) + tema.spazio.m;
}

function distanzaDalBordo(margineDiSistema: number): number {
  return Math.max(margineDiSistema, tema.spazio.m);
}

export function MenuCliente({ state, navigateToTab }: BottomTabBarProps) {
  const { sessione, caricamento } = useSessione();
  const { bottom } = useSafeAreaInsets();
  const attiva = (state.routes[state.index]?.name ?? 'index') as SchedaCliente;

  function seleziona(scheda: SchedaCliente) {
    // Mentre la sessione salvata si sta leggendo si cambia solo scheda: decide la guardia.
    if (richiedeAccesso(scheda) && !sessione && !caricamento) {
      ricordaRitorno(scheda);
      router.push('/accesso');
      return;
    }
    const rotta = state.routes.find((voce) => voce.name === scheda);
    if (rotta && scheda !== attiva) navigateToTab(rotta.key);
  }

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: distanzaDalBordo(bottom),
        alignItems: 'center',
        paddingHorizontal: tema.spazio.margineSchermata,
      }}
    >
      <BarraMenu
        voci={vociMenuCliente}
        attiva={attiva}
        onSeleziona={seleziona}
        // Su schermo medio e largo la barra resta in basso, larga quanto la colonna (T1-05).
        style={{ width: '100%', maxWidth: tema.larghezza.colonnaCliente }}
      />
    </View>
  );
}

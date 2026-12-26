// Menu del cliente collegato alle schede di (cliente). Sotto i 900 punti è la Barra del menu in
// basso, larga al massimo `larghezza.menu-in-basso`; da 900 punti è la Barra in alto con il marchio
// (decisione SW-01). Prenota, Carta e Profilo chiedono l'accesso: le voci restano visibili e, per
// chi non è entrato, portano al benvenuto ricordando da dove si veniva (src/lib/ritorno.ts).
// Sotto i 900 punti, nella scheda Prenota il menu in basso non si mostra (i passi hanno il loro piede).
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarraAlta } from '@/components/barra-alta';
import {
  BarraMenu,
  useMargineBarraMenu,
  type PropsBarraMenu,
  type VoceMenu,
} from '@/components/barra-menu';
import { Logo } from '@/components/logo';
import { Campanella } from '@/components/miei-avvisi/campanella';
import { Pulsante } from '@/components/pulsante';
import { sfumaturaVelo, VeloInFondo } from '@/components/zona-sicura';
import { ricordaRitorno, type ChiaveRitorno } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';
import { tema, useLarghezza } from '@/theme';

export type SchedaCliente = 'index' | 'prenota' | 'carta' | 'profilo';

export const vociMenuCliente = [
  { chiave: 'index', nome: 'Home', icona: 'home' },
  { chiave: 'prenota', nome: 'Prenota', icona: 'prenota' },
  { chiave: 'carta', nome: 'Carta', icona: 'carta' },
  { chiave: 'profilo', nome: 'Profilo', icona: 'profilo' },
] as const satisfies readonly VoceMenu<SchedaCliente>[];

function richiedeAccesso(scheda: SchedaCliente): scheda is SchedaCliente & ChiaveRitorno {
  return scheda !== 'index';
}

/** Vero da 900 punti in su: il menu sta in alto e non copre il fondo della pagina. */
export function useMenuInAlto(): boolean {
  return useLarghezza() === 'larga';
}

/**
 * La Barra del menu al suo posto, per il cliente e per il gestionale. Dietro ha il velo: comincia
 * trasparente al bordo alto della barra, così il contenuto si intravede nel vetro, ed è pieno dal
 * suo bordo basso in giù, così sotto la barra non affiora niente (src/components/zona-sicura).
 */
export function MenuInBasso<Chiave extends string>(props: PropsBarraMenu<Chiave>) {
  const margine = useMargineBarraMenu();
  const { bottom } = useSafeAreaInsets();
  const dalBordo = distanzaDalBordo(bottom);
  return (
    <>
      <VeloInFondo pieno={dalBordo} sfumato={tema.misura.barraMenu} />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: dalBordo,
          alignItems: 'center',
          paddingHorizontal: margine,
        }}
      >
        <BarraMenu {...props} style={{ width: '100%', maxWidth: tema.larghezza.menuInBasso }} />
      </View>
    </>
  );
}

/**
 * Spazio da lasciare in fondo alle schermate del cliente perché il menu non copra il contenuto:
 * a fine pagina l'ultima riga si ferma sopra la barra, mai dietro il vetro.
 */
export function useSpazioSottoIlMenu(): number {
  const { bottom } = useSafeAreaInsets();
  const inAlto = useMenuInAlto();
  if (inAlto) return bottom + tema.spazio.xxl;
  return tema.misura.barraMenu + distanzaDalBordo(bottom) + sfumaturaVelo;
}

function distanzaDalBordo(margineDiSistema: number): number {
  return Math.max(margineDiSistema, tema.spazio.m);
}

export function MenuCliente({ state, navigateToTab, insets }: BottomTabBarProps) {
  const { sessione, caricamento } = useSessione();
  const inAlto = useMenuInAlto();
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

  if (inAlto) {
    return (
      <BarraAlta
        voci={vociMenuCliente}
        attiva={attiva}
        onSeleziona={seleziona}
        onMarchio={() => seleziona('index')}
        etichettaMarchio="Galluccio Parrucchieri, vai alla Home"
        margini={insets}
        // Il logo vettoriale arriva con la PR del logo: fino ad allora il nome del salone.
        marchio={<Logo posto="barraAlta" decorativo arrivoApertura />}
        azione={sessione ? <Campanella /> : caricamento ? null : <Accedi />}
      />
    );
  }

  // Durante i passi della prenotazione il menu in basso lascia il posto al pulsante del passo
  // (DESIGN.md, schermate 10 – 12): si esce con la freccia della testata.
  if (attiva === 'prenota') return null;

  return (
    <MenuInBasso
      voci={vociMenuCliente}
      attiva={attiva}
      onSeleziona={seleziona}
      sopra={state.routes[state.index]?.key}
    />
  );
}

function Accedi() {
  return <Pulsante titolo="Accedi" variante="secondario" onPress={() => router.push('/accesso')} />;
}

const percorsiSchede = {
  index: '/',
  prenota: '/prenota',
  carta: '/carta',
  profilo: '/profilo',
} as const satisfies Record<SchedaCliente, string>;

/**
 * La Barra in alto per le schermate fuori dalle schede (gli appuntamenti): da 900 punti ogni
 * schermata del cliente ha il marchio e le voci in alto (SW-01). Sotto i 900 non c'è niente: lì
 * le schermate fuori dal menu hanno solo la freccia. Lavori e vetrina li vede anche il visitatore:
 * per lui c'è "Accedi", e le voci che chiedono l'accesso portano al benvenuto.
 */
export function BarraAltaFuoriDalleSchede({ attiva }: { attiva: SchedaCliente }) {
  const inAlto = useMenuInAlto();
  const { top, left, right } = useSafeAreaInsets();
  const { sessione, caricamento } = useSessione();
  if (!inAlto) return null;
  return (
    <BarraAlta
      voci={vociMenuCliente}
      attiva={attiva}
      onSeleziona={(scheda) => {
        if (richiedeAccesso(scheda) && !sessione && !caricamento) {
          ricordaRitorno(scheda);
          router.push('/accesso');
        } else router.navigate(percorsiSchede[scheda]);
      }}
      onMarchio={() => router.navigate('/')}
      etichettaMarchio="Galluccio Parrucchieri, vai alla Home"
      margini={{ top, left, right }}
      marchio={<Logo posto="barraAlta" decorativo />}
      azione={sessione ? <Campanella /> : caricamento ? null : <Accedi />}
    />
  );
}

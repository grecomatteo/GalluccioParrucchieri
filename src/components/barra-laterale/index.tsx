// Barra laterale del gestionale su schermo largo (da 900 punti, schermate 22 – 23): il logo in
// alto, un'azione (dalla PR del nuovo appuntamento, "Nuovo appuntamento"), le voci del menu una
// sotto l'altra e, in fondo, ciò che chi la usa ci mette (il mini calendario e la card "Fine giornata").
// Come la Barra del menu non sa nulla della navigazione: riceve le voci e dice quale è stata
// toccata. Sta ferma a sinistra; se lo schermo è basso o il testo è grande, scorre da sola.
// Per lo screen reader le voci sono schede su iPad e collegamenti con aria-current sul sito.
import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  View,
  type PressableStateCallbackType,
} from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import type { VoceMenu } from '@/components/barra-menu';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsBarraLaterale<Chiave extends string> = {
  voci: readonly VoceMenu<Chiave>[];
  attiva: Chiave;
  onSeleziona: (chiave: Chiave) => void;
  /** Il logo, in alto. */
  marchio: ReactNode;
  /** Sotto il logo: il pulsante principale del gestionale. */
  azione?: ReactNode;
  /** Sotto le voci: mini calendario, card "Fine giornata". */
  children?: ReactNode;
  /** Margini di sistema (barra di stato, tacca a sinistra con l'iPad girato). */
  margini?: { top: number; bottom: number; left: number };
};

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export function BarraLaterale<Chiave extends string>({
  voci,
  attiva,
  onSeleziona,
  marchio,
  azione,
  children,
  margini = { top: 0, bottom: 0, left: 0 },
}: PropsBarraLaterale<Chiave>) {
  return (
    <View
      testID="barra-laterale"
      // Sul sito diventa un <nav>: chi usa lo screen reader salta subito al menu.
      role="navigation"
      style={{
        width: tema.larghezza.barraLaterale + margini.left,
        backgroundColor: tema.colori.sfondo,
        borderRightWidth: 1,
        borderRightColor: tema.colori.bordo,
        // Fuori da ciò che scorre: niente passa sotto l'orologio e la batteria.
        paddingTop: margini.top,
      }}
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: tema.spazio.l,
          paddingTop: tema.spazio.l,
          paddingBottom: margini.bottom + tema.spazio.l,
          paddingLeft: margini.left + tema.spazio.m,
          paddingRight: tema.spazio.m,
        }}
      >
        <View style={{ alignItems: 'center' }}>{marchio}</View>
        {azione}
        <VociLaterali voci={voci} attiva={attiva} onSeleziona={onSeleziona} />
        {children}
      </ScrollView>
    </View>
  );
}

/** Le voci, poche e fisse (tre o quattro): un elenco semplice, senza virtualizzazione. */
function VociLaterali<Chiave extends string>({
  voci,
  attiva,
  onSeleziona,
}: Pick<PropsBarraLaterale<Chiave>, 'voci' | 'attiva' | 'onSeleziona'>) {
  const sulSito = Platform.OS === 'web';
  return (
    <View
      testID="barra-laterale-voci"
      accessibilityRole={sulSito ? undefined : 'tablist'}
      style={{ gap: tema.spazio.xxs }}
    >
      {voci.map((voce, indice) => {
        const eAttiva = voce.chiave === attiva;
        return (
          <Pressable
            key={voce.chiave}
            testID={`barra-laterale-${voce.chiave}`}
            onPress={() => onSeleziona(voce.chiave)}
            accessibilityRole={sulSito ? 'link' : 'tab'}
            accessibilityLabel={voce.nome}
            accessibilityHint={
              Platform.OS === 'android' ? `${indice + 1} di ${voci.length}` : undefined
            }
            aria-selected={sulSito ? undefined : eAttiva}
            {...ariaSito({ 'aria-current': eAttiva ? 'page' : undefined })}
            style={(stato: StatoPressione) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: tema.spazio.s,
              minHeight: tema.misura.areaToccabileMinima,
              paddingHorizontal: tema.spazio.s,
              paddingVertical: tema.spazio.xs,
              borderRadius: tema.raggio.controllo,
              backgroundColor: eAttiva || stato.hovered ? tema.colori.superficie : 'transparent',
              opacity: stato.pressed ? tema.opacita.premuto : 1,
            })}
          >
            {(stato: StatoPressione) => {
              const chiara = eAttiva || stato.hovered === true;
              return (
                <>
                  <Icona
                    nome={voce.icona}
                    peso={eAttiva ? 'fill' : 'regular'}
                    colore={chiara ? 'testo' : 'testoSecondario'}
                    decorativa
                  />
                  <Testo
                    stile={eAttiva ? 'riga' : 'corpo'}
                    colore={chiara ? 'testo' : 'testoSecondario'}
                    style={{ flex: 1 }}
                  >
                    {voce.nome}
                  </Testo>
                </>
              );
            }}
          </Pressable>
        );
      })}
    </View>
  );
}

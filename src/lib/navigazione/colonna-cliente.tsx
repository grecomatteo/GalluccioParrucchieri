// Contenitore delle schermate del cliente: fondo del tema; la zona che scorre comincia sotto la
// barra di stato, così il contenuto sparisce al suo bordo e non passa sotto l'ora
// (src/components/zona-sicura); una colonna centrata che si allarga con la finestra (DESIGN.md, "Griglia"), e spazio in fondo perché il menu
// non copra l'ultima riga. Telefono: tutta la larghezza. Fascia media: al massimo
// `larghezza.colonna-media`. Schermo largo: `larghezza.contenuto`, o `larghezza.lettura` per le
// pagine da leggere o compilare.
import type { ReactNode } from 'react';
import {
  Platform,
  RefreshControl,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useMargineInAlto } from '@/components/zona-sicura';
import { tema, useLarghezza, type Fascia } from '@/theme';

import { useSpazioSottoIlMenu } from './menu-cliente';

export type TipoColonna = 'contenuto' | 'lettura';

type Props = {
  children: ReactNode;
  /** `lettura` per profilo, impostazioni e testi lunghi: resta stretta anche su schermo largo. */
  tipo?: TipoColonna;
  /** Contenuto al centro dello schermo (schermate brevi, come "Arriva con la prossima versione"). */
  centrata?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Trascinando in giù si ricarica (Home): `inCorso` mostra la rotella di sistema in oro. */
  aggiorna?: { inCorso: boolean; onAggiorna: () => void };
  /**
   * Pagine fatte di sezioni (Home): su schermo largo le sezioni si separano di più, 72 per il
   * cliente e 96 sulla pagina pubblica (DESIGN.md, "Griglia"). Sotto i 900 punti resta 24.
   */
  sezioni?: 'cliente' | 'pubblica';
  /**
   * Pagina di solo testo, senza controlli: sul sito la zona che scorre si raggiunge con Tab e si
   * scorre con le frecce (WCAG 2.1.1), anche quando il testo ingrandito non ci sta.
   */
  soloTesto?: boolean;
  testID?: string;
};

/** Spazio tra i figli della colonna. */
export function spazioTraSezioni(larga: boolean, sezioni?: 'cliente' | 'pubblica'): number {
  if (!larga || !sezioni) return tema.spazio.traGruppi;
  return sezioni === 'pubblica' ? tema.spazio.traSezioniPubblica : tema.spazio.traSezioniLarga;
}

/** Larghezza massima della colonna per fascia e tipo; `undefined` vuol dire tutta la larghezza. */
export function larghezzaColonna(fascia: Fascia, tipo: TipoColonna): number | undefined {
  if (fascia === 'compatta') return undefined;
  if (tipo === 'lettura') return tema.larghezza.lettura;
  return fascia === 'media' ? tema.larghezza.colonnaMedia : tema.larghezza.contenuto;
}

export function ColonnaCliente({
  children,
  tipo = 'contenuto',
  centrata = false,
  style,
  aggiorna,
  sezioni,
  soloTesto = false,
  testID,
}: Props) {
  const top = useMargineInAlto();
  const spazioSotto = useSpazioSottoIlMenu();
  const fascia = useLarghezza();
  const larga = fascia === 'larga';

  return (
    // Su schermo largo sopra c'è la barra in alto, che tiene conto dei margini di sistema.
    <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: larga ? 0 : top }}>
      <ScrollView
        testID={testID}
        tabIndex={soloTesto && Platform.OS === 'web' ? 0 : undefined}
        refreshControl={
          aggiorna ? (
            <RefreshControl
              refreshing={aggiorna.inCorso}
              onRefresh={aggiorna.onAggiorna}
              tintColor={tema.colori.oro}
              colors={[tema.colori.suOro]}
              progressBackgroundColor={tema.colori.oro}
            />
          ) : undefined
        }
        style={{ flex: 1, backgroundColor: tema.colori.sfondo }}
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingTop: larga ? tema.spazio.xxl : tema.spazio.m,
          paddingBottom: spazioSotto,
          paddingHorizontal: larga ? tema.spazio.xxl : tema.spazio.margineSchermata,
        }}
      >
        <View
          style={[
            {
              width: '100%',
              maxWidth: larghezzaColonna(fascia, tipo),
              gap: spazioTraSezioni(larga, sezioni),
            },
            centrata && { flex: 1, justifyContent: 'center' },
            style,
          ]}
        >
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

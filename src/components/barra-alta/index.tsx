// Barra in alto del cliente su schermo largo (da 900 punti, decisione SW-01): il marchio a sinistra,
// che porta alla Home, a destra le stesse quattro voci della Barra del menu e un'azione (per
// esempio "Accedi"). Come la Barra del menu non sa nulla della navigazione: riceve le voci e dice
// quale è stata toccata. Resta ferma in cima mentre la pagina scorre.
// Per lo screen reader le voci sono schede su iPad e collegamenti con aria-current sul sito, come
// nella Barra del menu.
import type { ReactNode } from 'react';
import { Platform, Pressable, View, type PressableStateCallbackType } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import type { VoceMenu } from '@/components/barra-menu';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsBarraAlta<Chiave extends string> = {
  voci: readonly VoceMenu<Chiave>[];
  attiva: Chiave;
  onSeleziona: (chiave: Chiave) => void;
  /** Il logo, o un suo sostituto: toccandolo si torna alla Home. */
  marchio: ReactNode;
  /** Nome del marchio per lo screen reader, per esempio "Galluccio Parrucchieri, vai alla Home". */
  etichettaMarchio: string;
  onMarchio: () => void;
  /** Margini di sistema (notch, barra di stato), da quelle del navigatore. */
  margini?: { top: number; left: number; right: number };
  /** Dopo le voci, a destra: "Accedi" per chi non è entrato. */
  azione?: ReactNode;
};

/** Sul sito Pressable dice anche se il mouse è sopra; sul telefono `hovered` non arriva mai. */
type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export function BarraAlta<Chiave extends string>({
  voci,
  attiva,
  onSeleziona,
  marchio,
  etichettaMarchio,
  onMarchio,
  azione,
  margini = { top: 0, left: 0, right: 0 },
}: PropsBarraAlta<Chiave>) {
  const sulSito = Platform.OS === 'web';
  return (
    <View
      testID="barra-alta"
      // Sul sito diventa un <nav>: chi usa lo screen reader salta subito al menu.
      role="navigation"
      style={{
        minHeight: tema.misura.barraAlta,
        backgroundColor: tema.colori.sfondo,
        borderBottomWidth: 1,
        borderBottomColor: tema.colori.bordo,
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: margini.top,
        paddingLeft: margini.left + tema.spazio.xxl,
        paddingRight: margini.right + tema.spazio.xxl,
      }}
    >
      <View
        style={{
          width: '100%',
          maxWidth: tema.larghezza.contenuto,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: tema.spazio.l,
        }}
      >
        <Pressable
          onPress={onMarchio}
          accessibilityRole="link"
          accessibilityLabel={etichettaMarchio}
          style={{
            minHeight: tema.misura.areaToccabileMinima,
            justifyContent: 'center',
            flexShrink: 1,
          }}
        >
          {marchio}
        </Pressable>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: tema.spazio.s,
            flexShrink: 1,
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
          }}
        >
          <View
            testID="barra-alta-voci"
            accessibilityRole={sulSito ? undefined : 'tablist'}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: tema.spazio.xs,
              flexWrap: 'wrap',
              justifyContent: 'flex-end',
            }}
          >
            {voci.map((voce, indice) => {
              const eAttiva = voce.chiave === attiva;
              return (
                <Pressable
                  key={voce.chiave}
                  testID={`barra-alta-${voce.chiave}`}
                  onPress={() => onSeleziona(voce.chiave)}
                  accessibilityRole={sulSito ? 'link' : 'tab'}
                  accessibilityLabel={voce.nome}
                  // VoiceOver e il sito dicono già la posizione; TalkBack no.
                  accessibilityHint={
                    Platform.OS === 'android' ? `${indice + 1} di ${voci.length}` : undefined
                  }
                  aria-selected={sulSito ? undefined : eAttiva}
                  {...ariaSito({ 'aria-current': eAttiva ? 'page' : undefined })}
                  style={(stato: StatoPressione) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: tema.spazio.xs,
                    minHeight: tema.misura.areaToccabileMinima,
                    paddingHorizontal: tema.spazio.m,
                    borderRadius: tema.raggio.pillola,
                    backgroundColor:
                      eAttiva || stato.hovered ? tema.colori.superficie : 'transparent',
                    opacity: stato.pressed ? opacitaVocePremuta : 1,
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
                        <Testo stile="secondario" colore={chiara ? 'testo' : 'testoSecondario'}>
                          {voce.nome}
                        </Testo>
                      </>
                    );
                  }}
                </Pressable>
              );
            })}
          </View>
          {azione}
        </View>
      </View>
    </View>
  );
}

const opacitaVocePremuta = 0.6;

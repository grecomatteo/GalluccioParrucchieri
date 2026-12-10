// Barra in alto del cliente su schermo largo (da 900 punti, decisione SW-01): il marchio a sinistra,
// che porta alla Home, a destra le stesse quattro voci della Barra del menu e un'azione (per
// esempio "Accedi"). Come la Barra del menu non sa nulla della navigazione: riceve le voci e dice
// quale è stata toccata. Resta ferma in cima mentre la pagina scorre.
import type { ReactNode } from 'react';
import { Pressable, View, type PressableStateCallbackType } from 'react-native';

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
  onMarchio: () => void;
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
  onMarchio,
  azione,
}: PropsBarraAlta<Chiave>) {
  return (
    <View
      testID="barra-alta"
      style={{
        minHeight: tema.misura.barraAlta,
        backgroundColor: tema.colori.sfondo,
        borderBottomWidth: 1,
        borderBottomColor: tema.colori.bordo,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: tema.spazio.xxl,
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
          accessibilityLabel="Galluccio Parrucchieri, vai alla Home"
          style={{
            minHeight: tema.misura.areaToccabileMinima,
            justifyContent: 'center',
          }}
        >
          {marchio}
        </Pressable>
        <View
          accessibilityRole="tablist"
          style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xs }}
        >
          {voci.map((voce, indice) => {
            const eAttiva = voce.chiave === attiva;
            return (
              <Pressable
                key={voce.chiave}
                testID={`barra-alta-${voce.chiave}`}
                onPress={() => onSeleziona(voce.chiave)}
                accessibilityRole="tab"
                accessibilityLabel={voce.nome}
                accessibilityHint={`${indice + 1} di ${voci.length}`}
                accessibilityState={{ selected: eAttiva }}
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
          {azione}
        </View>
      </View>
    </View>
  );
}

const opacitaVocePremuta = 0.6;

// Mini calendario del mese, nella barra laterale del gestionale (schermate 22 – 23): nome del mese
// con le frecce, sigle dei giorni da lunedì, una griglia di numeri. Il giorno scelto è chiaro con
// testo nero (come ogni selezionato), oggi ha il numero in oro. Toccare un giorno lo sceglie; il
// componente non sa cosa ne fa chi lo usa (l'agenda apre quel giorno).
// Per lo screen reader è un gruppo di scelte esclusive: ogni giorno si legge per esteso.
import { Pressable, View, type PressableStateCallbackType } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { nomeGiorno, nomeMese, type Giorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

import {
  giornoDellaSettimana,
  meseVicino,
  settimaneDelMese,
  stessaData,
  type DataCalendario,
  type Mese,
} from './mese';

export type { DataCalendario, Mese } from './mese';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

export type PropsMiniCalendario = {
  /** Il mese mostrato. */
  mese: Mese;
  /** Oggi nel fuso del salone. */
  oggi: DataCalendario;
  selezionato: DataCalendario | null;
  onCambiaMese: (mese: Mese) => void;
  onSeleziona: (giorno: DataCalendario) => void;
  testID?: string;
};

const sigle = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

/** "Dicembre 2026". */
export function titoloMese({ anno, mese }: Mese): string {
  const nome = nomeMese(mese);
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${anno}`;
}

/** "Giovedì 10 dicembre 2026, oggi": il nome del giorno per lo screen reader. */
export function etichettaGiorno(data: DataCalendario, oggi: DataCalendario): string {
  const nome = nomeGiorno(giornoDellaSettimana(data) as Giorno);
  const testo = `${nome} ${data.giorno} ${nomeMese(data.mese)} ${data.anno}`;
  return stessaData(data, oggi) ? `${testo}, oggi` : testo;
}

export function MiniCalendario({
  mese,
  oggi,
  selezionato,
  onCambiaMese,
  onSeleziona,
  testID,
}: PropsMiniCalendario) {
  const titolo = titoloMese(mese);
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: tema.colori.superficie,
        borderRadius: tema.raggio.card,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        paddingVertical: tema.spazio.s,
        paddingHorizontal: tema.spazio.xs,
        gap: tema.spazio.xs,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Testo
          stile="riga"
          style={{ flex: 1, paddingLeft: tema.spazio.xs }}
          accessibilityRole="header"
        >
          {titolo}
        </Testo>
        <FrecciaMese
          icona="indietro"
          etichetta="Mese precedente"
          onPress={() => onCambiaMese(meseVicino(mese, -1))}
        />
        <FrecciaMese
          icona="avanti"
          etichetta="Mese successivo"
          onPress={() => onCambiaMese(meseVicino(mese, 1))}
        />
      </View>
      {/* Le sigle si leggono già nel nome di ogni giorno: per lo screen reader sono rumore. */}
      <View style={{ flexDirection: 'row' }} accessibilityElementsHidden aria-hidden>
        {sigle.map((sigla, i) => (
          <Testo
            key={i}
            stile="etichetta"
            style={{ flex: 1, textAlign: 'center' }}
            maxFontSizeMultiplier={scalaMassimaGiorni}
          >
            {sigla}
          </Testo>
        ))}
      </View>
      <GruppoScelte nome={`Giorno, ${titolo}`} style={{ gap: tema.spazio.xxs }}>
        {settimaneDelMese(mese).map((settimana, riga) => (
          <View key={riga} style={{ flexDirection: 'row' }}>
            {settimana.map((numero, colonna) =>
              numero === null ? (
                <View key={colonna} style={{ flex: 1 }} />
              ) : (
                <CellaGiorno
                  key={colonna}
                  data={{ ...mese, giorno: numero }}
                  oggi={oggi}
                  selezionato={stessaData({ ...mese, giorno: numero }, selezionato)}
                  onSeleziona={onSeleziona}
                />
              ),
            )}
          </View>
        ))}
      </GruppoScelte>
    </View>
  );
}

/**
 * I numeri crescono con il testo di sistema fino al 150%: sette per riga, oltre non starebbero
 * nella barra laterale. Lo screen reader li legge per esteso comunque.
 */
export const scalaMassimaGiorni = 1.5;

function CellaGiorno({
  data,
  oggi,
  selezionato,
  onSeleziona,
}: {
  data: DataCalendario;
  oggi: DataCalendario;
  selezionato: boolean;
  onSeleziona: (giorno: DataCalendario) => void;
}) {
  const eOggi = stessaData(data, oggi);
  const scegli = () => onSeleziona(data);
  return (
    <Pressable
      testID={`giorno-${data.giorno}`}
      onPress={scegli}
      onKeyDown={spazioSuSito(scegli)}
      accessibilityRole="radio"
      accessibilityLabel={etichettaGiorno(data, oggi)}
      aria-checked={selezionato}
      style={(stato: StatoPressione) => ({
        flex: 1,
        minHeight: tema.misura.giornoMiniCalendario,
        borderRadius: tema.raggio.blocco,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selezionato
          ? tema.colori.testo
          : stato.hovered || stato.pressed
            ? tema.colori.superficieAlta
            : 'transparent',
      })}
    >
      <Testo
        stile="secondario"
        colore={selezionato ? 'suOro' : eOggi ? 'oro' : 'testo'}
        cifreFisse
        maxFontSizeMultiplier={scalaMassimaGiorni}
      >
        {String(data.giorno)}
      </Testo>
    </Pressable>
  );
}

function FrecciaMese({
  icona,
  etichetta,
  onPress,
}: {
  icona: 'indietro' | 'avanti';
  etichetta: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      style={({ pressed }) => ({
        width: tema.misura.areaToccabileMinima,
        height: tema.misura.areaToccabileMinima,
        borderRadius: tema.raggio.controllo,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} colore="testoSecondario" decorativa />
    </Pressable>
  );
}

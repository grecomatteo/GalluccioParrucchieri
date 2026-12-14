// Intestazione dell'agenda (schermate 22, 23 e 25): occhiello con il giorno o la settimana, titolo,
// conteggio degli appuntamenti, frecce per il giorno (o la settimana) prima e dopo, "Oggi" per
// tornarci, segmenti delle viste. Sul telefono in verticale
// sotto ci sono anche la striscia dei giorni della settimana e le pillole dei barbieri.
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { GruppoScelte } from '@/components/gruppo-scelte';
import { Icona } from '@/components/icona';
import { Pillola } from '@/components/pillola';
import { Skeleton } from '@/components/skeleton';
import { TesseraGiorno } from '@/components/tessera-giorno';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  giornoSettimana,
  numeroGiorno,
  settimanaDi,
  titoloGiorno,
  titoloSettimana,
} from '@/lib/gestionale/giorni';
import { siglaGiorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

export type PropsTestataAgenda = {
  giorno: string;
  oggi: string | null;
  /** Appuntamenti del giorno; `null` mentre si leggono, `undefined` se la lettura è fallita
   * (nessun conteggio: l'errore è già nella sezione sotto). */
  quanti: number | null | undefined;
  /** Il conteggio è di appuntamenti annullati ("2 annullati"). */
  annullati?: boolean;
  onGiorno: (giorno: string) => void;
  onSposta: (verso: -1 | 1) => void;
  /** Telefono in verticale: striscia dei giorni sotto il titolo. */
  compatta: boolean;
  /** Vista "Settimana": occhiello con la settimana e frecce di sette giorni. */
  settimana?: boolean;
  /** I segmenti delle viste, sotto il conteggio. */
  viste?: ReactNode;
};

export function TestataAgenda({
  giorno,
  oggi,
  quanti,
  annullati = false,
  onGiorno,
  onSposta,
  compatta,
  settimana = false,
  viste = null,
}: PropsTestataAgenda) {
  const giorni = settimana ? settimanaDi(giorno) : null;
  const eOggi = giorni ? oggi !== null && giorni.includes(oggi) : giorno === oggi;
  const occhiello = giorni
    ? `${eOggi ? 'Questa settimana' : 'Settimana'} · ${titoloSettimana(giorni)}`
    : eOggi
      ? `Oggi · ${titoloGiorno(giorno)}`
      : titoloGiorno(giorno);
  const passo = settimana ? 'Settimana' : 'Giorno';
  return (
    <View style={{ gap: tema.spazio.s }}>
      <View style={{ gap: tema.spazio.xxs }}>
        <Etichetta>{occhiello}</Etichetta>
        <Titolo livello="m">Agenda.</Titolo>
      </View>
      {/* Conteggio a sinistra, comandi a destra; con il testo grande i comandi vanno sotto. */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          columnGap: tema.spazio.s,
        }}
      >
        {quanti === undefined ? null : quanti === null ? (
          <Skeleton larghezza="40%" altezza={tema.testo.secondario.stile.fontSize ?? 0} />
        ) : (
          <Testo stile="secondario" accessibilityLiveRegion="polite">
            {annullati
              ? quanti === 1
                ? '1 annullato'
                : `${quanti} annullati`
              : quanti === 1
                ? '1 appuntamento'
                : `${quanti} appuntamenti`}
          </Testo>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' }}>
          {oggi && !eOggi ? (
            <Pillola titolo="Oggi" onPress={() => onGiorno(oggi)} testID="agenda-oggi" />
          ) : null}
          <Freccia icona="indietro" etichetta={`${passo} prima`} onPress={() => onSposta(-1)} />
          <Freccia icona="avanti" etichetta={`${passo} dopo`} onPress={() => onSposta(1)} />
        </View>
      </View>
      {viste}
      {compatta ? <StrisciaSettimana giorno={giorno} oggi={oggi} onGiorno={onGiorno} /> : null}
    </View>
  );
}

function Freccia({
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
      testID={`agenda-${icona}`}
      style={({ pressed }) => ({
        width: tema.misura.areaToccabileMinima,
        height: tema.misura.areaToccabileMinima,
        borderRadius: tema.raggio.controllo,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} decorativa />
    </Pressable>
  );
}

/** I sette giorni della settimana: sette tessere che stanno nella larghezza, o scorrono. */
function StrisciaSettimana({
  giorno,
  oggi,
  onGiorno,
}: {
  giorno: string;
  oggi: string | null;
  onGiorno: (giorno: string) => void;
}) {
  return (
    <GruppoScelte nome="Giorno">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -tema.spazio.margineSchermata }}
        contentContainerStyle={{
          paddingHorizontal: tema.spazio.margineSchermata,
          gap: tema.spazio.xs,
          flexGrow: 1,
        }}
      >
        <GiorniDellaSettimana giorno={giorno} oggi={oggi} onGiorno={onGiorno} />
      </ScrollView>
    </GruppoScelte>
  );
}

function GiorniDellaSettimana({
  giorno,
  oggi,
  onGiorno,
}: {
  giorno: string;
  oggi: string | null;
  onGiorno: (giorno: string) => void;
}) {
  return settimanaDi(giorno).map((g) => (
    <TesseraGiorno
      key={g}
      testID={`agenda-giorno-${g}`}
      sigla={siglaGiorno(giornoSettimana(g))}
      numero={numeroGiorno(g)}
      selezionato={g === giorno}
      onPress={() => onGiorno(g)}
      etichetta={g === oggi ? `${titoloGiorno(g)}, oggi` : titoloGiorno(g)}
      style={{ flex: 1 }}
    />
  ));
}

/** Le pillole dei barbieri: sul telefono in verticale una colonna alla volta, e nella settimana. */
export function PilloleBarbieri({
  barbieri,
  scelto,
  onScegli,
  margine = tema.spazio.margineSchermata,
  nome = 'Barbiere',
}: {
  barbieri: readonly { id: string; nome: string }[];
  scelto: string | null;
  onScegli: (id: string) => void;
  /** Il margine laterale della schermata: le pillole scorrono fino al bordo. */
  margine?: number;
  /** Nome del gruppo per lo screen reader: "Barbiere", o "Filtro" nell'elenco. */
  nome?: string;
}) {
  return (
    <GruppoScelte nome={nome}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -margine }}
        contentContainerStyle={{ paddingHorizontal: margine, gap: tema.spazio.xs }}
      >
        <VociBarbieri barbieri={barbieri} scelto={scelto} onScegli={onScegli} />
      </ScrollView>
    </GruppoScelte>
  );
}

function VociBarbieri({
  barbieri,
  scelto,
  onScegli,
}: {
  barbieri: readonly { id: string; nome: string }[];
  scelto: string | null;
  onScegli: (id: string) => void;
}) {
  return barbieri.map((b) => (
    <Pillola
      key={b.id}
      testID={`agenda-barbiere-${b.id}`}
      titolo={b.nome}
      selezionata={b.id === scelto}
      onPress={() => onScegli(b.id)}
    />
  ));
}

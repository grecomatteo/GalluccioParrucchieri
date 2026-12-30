// Intestazione dell'agenda (schermate 22, 23 e 25): il giorno o la settimana come titolo, il
// conteggio degli appuntamenti, frecce per il giorno (o la settimana) prima e dopo, "Oggi" per
// tornarci, segmenti delle viste. Sul telefono in verticale
// sotto ci sono anche la striscia dei giorni e le pillole dei barbieri.
import { Intestazione } from '@/components/intestazione';
import { useCallback, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Pillola } from '@/components/pillola';
import { PulsanteIcona } from '@/components/pulsante-icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { conMeseBreve, settimanaDi, titoloGiorno, titoloSettimana } from '@/lib/gestionale/giorni';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

import { StrisciaGiorni } from './striscia-giorni';

/** Fino a questa scala del testo il titolo sta su una riga sola. */
const scalaSuUnaRiga = 1.3;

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
  /** Vista "Settimana": titolo con la settimana e frecce di sette giorni. */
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
  // L'anno si dice solo se non è quello di oggi: scorrendo o con le frecce si può andare lontano.
  const ultimo = giorni?.at(-1) ?? giorno;
  const anno =
    oggi === null || oggi.slice(0, 4) === ultimo.slice(0, 4) ? '' : ` ${ultimo.slice(0, 4)}`;
  const esteso = `${giorni ? titoloSettimana(giorni) : titoloGiorno(giorno)}${anno}`;
  // Lo spazio che non si spezza fa stare il titolo su una riga: se non ci sta si rimpicciolisce. Sul
  // telefono il mese è la sigla, e l'agenda resta alta quanto prima. Con il testo ingrandito invece il
  // titolo cresce come gli altri, va a capo e dice il mese per intero.
  const ingrandito = useScalaTesto() > scalaSuUnaRiga;
  const titolo = ingrandito
    ? `${esteso}.`
    : `${compatta ? conMeseBreve(giorni ?? [giorno]) + anno : esteso}.`.replace(/ /g, '\u00a0');
  const passo = settimana ? 'Settimana' : 'Giorno';
  const conteggio =
    typeof quanti === 'number'
      ? [eOggi ? (giorni ? 'Questa settimana' : 'Oggi') : null, testoConteggio(quanti, annullati)]
          .filter(Boolean)
          .join(', ')
      : null;
  useAnnuncioSuIphone(conteggio);
  return (
    <View style={{ gap: tema.spazio.s }}>
      <Intestazione titolo={titolo} etichetta={esteso} />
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
            {conteggio}
          </Testo>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' }}>
          {oggi && !eOggi ? (
            <Pillola titolo="Oggi" onPress={() => onGiorno(oggi)} testID="agenda-oggi" />
          ) : null}
          <PulsanteIcona
            icona="indietro"
            etichetta={`${passo} prima`}
            onPress={() => onSposta(-1)}
            testID="agenda-indietro"
          />
          <PulsanteIcona
            icona="avanti"
            etichetta={`${passo} dopo`}
            onPress={() => onSposta(1)}
            testID="agenda-avanti"
          />
        </View>
      </View>
      {viste}
      {compatta ? <StrisciaGiorni giorno={giorno} oggi={oggi} onGiorno={onGiorno} /> : null}
    </View>
  );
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
  // Quella scelta si porta in vista (0.3.0-P32): con molti barbieri l'ultimo resta fuori dallo schermo
  // e sembra che nessuno sia scelto. Se si vede già, la fila sta ferma.
  const riduciMovimento = useReducedMotion();
  const fila = useRef<ComponentRef<typeof ScrollView>>(null);
  const misure = useRef({ larghezza: 0, scorsa: 0, voci: new Map<string, Posto>() });
  const giaMostrata = useRef(false);
  const mostraScelta = useCallback(() => {
    const { larghezza, scorsa, voci } = misure.current;
    const posto = scelto === null ? undefined : voci.get(scelto);
    if (!posto || larghezza === 0) return;
    const animated = giaMostrata.current && !riduciMovimento;
    giaMostrata.current = true;
    if (posto.x >= scorsa && posto.x + posto.larghezza <= scorsa + larghezza) return;
    const x = Math.max(0, posto.x - (larghezza - posto.larghezza) / 2);
    fila.current?.scrollTo({ x, animated });
  }, [scelto, riduciMovimento]);
  useEffect(mostraScelta, [mostraScelta]);

  return (
    <GruppoScelte nome={nome}>
      <ScrollView
        ref={fila}
        testID="pillole-barbieri"
        onLayout={(e) => {
          misure.current.larghezza = e.nativeEvent.layout.width;
          mostraScelta();
        }}
        onScroll={(e) => {
          misure.current.scorsa = e.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={64}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -margine }}
        contentContainerStyle={{ paddingHorizontal: margine, gap: tema.spazio.xs }}
      >
        {barbieri.map((b) => (
          <View
            key={b.id}
            testID={`posto-${b.id}`}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              misure.current.voci.set(b.id, { x, larghezza: width });
              if (b.id === scelto) mostraScelta();
            }}
          >
            <Pillola
              testID={`agenda-barbiere-${b.id}`}
              titolo={b.nome}
              selezionata={b.id === scelto}
              onPress={() => onScegli(b.id)}
            />
          </View>
        ))}
      </ScrollView>
    </GruppoScelte>
  );
}

/** Dove sta una pillola nella fila. */
type Posto = { x: number; larghezza: number };

function testoConteggio(quanti: number, annullati: boolean): string {
  if (annullati) return quanti === 1 ? '1 annullato' : `${quanti} annullati`;
  return quanti === 1 ? '1 appuntamento' : `${quanti} appuntamenti`;
}

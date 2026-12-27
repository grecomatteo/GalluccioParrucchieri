// "I nostri lavori" e "In vetrina" in Home (schermata 7). Sul telefono scorrono di lato e si
// scaricano solo le foto vicine; da 600 punti sono una riga ferma di 3 o 4, perché con il mouse
// scorrere di lato è scomodo. Una sezione vuota non c'è, e non lascia uno spazio.
import { router } from 'expo-router';
import { memo, useCallback, useState, type ReactElement } from 'react';
import { Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';

import { Foto } from '@/components/foto';
import { Targhetta } from '@/components/foto/targhetta';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { prezzoInEuro } from '@/lib/prezzo';
import type { LavoroInHome } from '@/lib/salone/contenuti-home';
import { descrizioneFoto } from '@/lib/salone/lavori';
import { etichettaProdotto, prezzoPerUnita, type Prodotto } from '@/lib/salone/vetrina';
import { tema, useFinestra, useLarghezza } from '@/theme';
import {
  useFinestraPiccola,
  useInColonna,
  useScalaTesto,
  useUnaParolaPerRiga,
} from '@/theme/scala-sito';

import { Sezione } from './sezione';

const spazio = tema.spazio.s;
/** Le foto dei tagli sono quasi sempre in piedi. */
const proporzioneLavoro = 4 / 5;

/** Oltre questa scala del testo nomi e prezzi non stanno più in mezza riga. */
const scalaTessereLarghe = 1.15;

/**
 * Sul telefono due tessere e un pezzo della successiva, che dice che si scorre; una e un pezzo con
 * il testo ingrandito o su un telefono piccolo. Si misura il posto vero: in orizzontale ci sono anche i margini del telefono.
 */
function useTessereHome() {
  const fascia = useLarghezza();
  const finestra = useFinestra().larghezza;
  const scala = useScalaTesto();
  const inColonna = useInColonna();
  // Anche la scala del testo si conosce solo nel browser: prima, le sagome dell'HTML.
  const piccola = useFinestraPiccola();
  // Un pezzo più piccolo della tessera dopo: in quella intera deve stare una parola lunga.
  const una = useUnaParolaPerRiga();
  const larghe = finestra !== null && (scala > scalaTessereLarghe || inColonna || piccola);
  const [misurata, setMisurata] = useState<number | null>(null);
  // Nell'HTML statico del sito la finestra non si conosce: vale un telefono.
  const colonna = misurata ?? (finestra ?? 390) - 2 * tema.spazio.margineSchermata;
  const quante = fascia === 'larga' ? 4 : fascia === 'media' ? 3 : una ? 1.1 : larghe ? 1.3 : 2.3;
  const spazi = Math.ceil(quante) - 1;
  return {
    scorre: fascia === 'compatta',
    quante: Math.ceil(quante),
    lato: Math.max(0, Math.floor((colonna - spazio * spazi) / quante)),
    misura: (e: LayoutChangeEvent) => setMisurata(e.nativeEvent.layout.width),
  };
}

function Fila<T extends { id: string }>({
  voci,
  disegna,
  testID,
}: {
  voci: readonly T[];
  /** Deve restare la stessa tra un disegno e l'altro (`useCallback`). */
  disegna: (voce: T, lato: number, rimandata: boolean) => ReactElement;
  testID: string;
}) {
  const { scorre, quante, lato, misura } = useTessereHome();
  const margine = tema.spazio.margineSchermata;
  // Le voci sono al massimo 10: si disegnano tutte, così la riga è subito alta quanto deve, ma ogni
  // foto si scarica solo quando manca una tessera ad arrivarci. Poi resta.
  const [arrivate, setArrivate] = useState(0);
  if (!scorre) {
    return (
      <View testID={testID} onLayout={misura} style={{ flexDirection: 'row', gap: spazio }}>
        {voci.slice(0, quante).map((v) => (
          <View key={v.id}>{disegna(v, lato, false)}</View>
        ))}
      </View>
    );
  }
  return (
    <View onLayout={misura}>
      <ScrollView
        testID={testID}
        horizontal
        onScroll={(e) => {
          const passate = Math.ceil(e.nativeEvent.contentOffset.x / (lato + spazio));
          setArrivate((prima) => Math.max(prima, passate));
        }}
        scrollEventThrottle={100}
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -margine }}
        contentContainerStyle={{ paddingHorizontal: margine, gap: spazio }}
      >
        {voci.map((v, n) => (
          <View key={v.id}>{disegna(v, lato, n > arrivate + quante)}</View>
        ))}
      </ScrollView>
    </View>
  );
}

function FilaSkeleton({ proporzione, conTesto }: { proporzione: number; conTesto?: boolean }) {
  const { quante, lato, misura } = useTessereHome();
  return (
    <View onLayout={misura} style={{ flexDirection: 'row', gap: spazio, overflow: 'hidden' }}>
      {Array.from({ length: quante }, (_, n) => (
        <View key={n} style={{ width: lato, gap: tema.spazio.xs }}>
          <Skeleton altezza={Math.round(lato / proporzione)} />
          {conTesto ? <Skeleton larghezza="70%" altezza={tema.spazio.m} /> : null}
          {conTesto ? <Skeleton larghezza="40%" altezza={tema.spazio.l} /> : null}
        </View>
      ))}
    </View>
  );
}

/**
 * Le sagome stanno anche nell'HTML statico del sito: tengono il posto, così quando arrivano le foto
 * "Dove siamo" non si sposta. Senza contenuti la sezione si toglie, e lì la pagina si accorcia.
 */
export function NostriLavori({
  lavori,
  fuso,
}: {
  /** `undefined` finché non sono arrivati. */
  lavori: readonly LavoroInHome[] | undefined;
  fuso: string | null;
}) {
  const disegna = useCallback(
    (l: LavoroInHome, lato: number, rimandata: boolean) => (
      <TesseraLavoro lavoro={l} lato={lato} fuso={fuso} rimandata={rimandata} />
    ),
    [fuso],
  );
  if (lavori?.length === 0) return null;
  return (
    <Sezione titolo="I nostri lavori." azione={tuttiILavori} testID="sezione-lavori">
      {lavori ? (
        <Fila voci={lavori} disegna={disegna} testID="lavori-in-home" />
      ) : (
        <GruppoSkeleton etichetta="Caricamento dei lavori">
          <FilaSkeleton proporzione={proporzioneLavoro} />
        </GruppoSkeleton>
      )}
    </Sezione>
  );
}

const tuttiILavori = {
  titolo: 'Vedi tutti',
  etichetta: 'Vedi tutti i lavori',
  onPress: () => router.push('/lavori'),
  testID: 'tutti-i-lavori',
};

const TesseraLavoro = memo(function TesseraLavoro({
  lavoro,
  lato,
  fuso,
  rimandata,
}: {
  lavoro: LavoroInHome;
  lato: number;
  rimandata: boolean;
  fuso: string | null;
}) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/lavori/[id]', params: { id: lavoro.id } })}
      accessibilityRole="link"
      accessibilityLabel={descrizioneFoto(lavoro, fuso)}
      testID={`home-lavoro-${lavoro.id}`}
      style={({ pressed }) => ({
        width: lato,
        borderRadius: tema.raggio.controllo,
        overflow: 'hidden',
        opacity: pressed ? tema.opacita.premutoPieno : 1,
      })}
    >
      <Foto
        percorso={lavoro.foto}
        larghezza={lato}
        proporzione={proporzioneLavoro}
        rimandata={rimandata}
      />
      {lavoro.barbiere ? (
        <View
          style={{
            position: 'absolute',
            top: tema.spazio.xs,
            left: tema.spazio.xs,
            right: tema.spazio.xs,
            alignItems: 'flex-start',
          }}
        >
          <Targhetta testo={lavoro.barbiere.nome} righe={2} />
        </View>
      ) : null}
    </Pressable>
  );
});

const disegnaProdotto = (p: Prodotto, lato: number, rimandata: boolean) => (
  <TesseraProdotto prodotto={p} lato={lato} rimandata={rimandata} />
);

export function InVetrina({ prodotti }: { prodotti: readonly Prodotto[] | undefined }) {
  if (prodotti?.length === 0) return null;
  return (
    <Sezione titolo="In vetrina." azione={tuttiIProdotti} testID="sezione-vetrina">
      {prodotti ? (
        <Fila voci={prodotti} disegna={disegnaProdotto} testID="prodotti-in-home" />
      ) : (
        <GruppoSkeleton etichetta="Caricamento dei prodotti">
          <FilaSkeleton proporzione={1} conTesto />
        </GruppoSkeleton>
      )}
    </Sezione>
  );
}

const apriVetrina = () => router.push('/vetrina');
const tuttiIProdotti = {
  titolo: 'Tutti i prodotti',
  etichetta: 'Tutti i prodotti',
  onPress: apriVetrina,
  testID: 'tutti-i-prodotti',
};

const TesseraProdotto = memo(function TesseraProdotto({
  prodotto: p,
  lato,
  rimandata,
}: {
  prodotto: Prodotto;
  lato: number;
  rimandata: boolean;
}) {
  const perUnita = prezzoPerUnita(p.prezzoCentesimi, p.quantita, p.unita);
  return (
    <Pressable
      onPress={apriVetrina}
      accessibilityRole="link"
      accessibilityLabel={etichettaProdotto(p)}
      testID={`home-prodotto-${p.id}`}
      style={({ pressed }) => ({
        width: lato,
        gap: tema.spazio.xs,
        opacity: pressed ? tema.opacita.premutoPieno : 1,
      })}
    >
      <Foto
        percorso={p.foto}
        larghezza={lato}
        rimandata={rimandata}
        style={{ borderRadius: tema.raggio.controllo }}
      />
      <Testo stile="riga">{p.nome}</Testo>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: tema.spazio.xs,
        }}
      >
        <Testo stile="numero">{prezzoInEuro(p.prezzoCentesimi)}</Testo>
        {perUnita ? (
          <Testo stile="secondario" colore="testoSecondario">
            {perUnita}
          </Testo>
        ) : null}
      </View>
    </Pressable>
  );
});

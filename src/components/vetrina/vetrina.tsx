// "In vetrina" (schermata 9): i prodotti che il salone usa e vende, da guardare e basta. Nessun
// pulsante che sembri un acquisto; accanto al prezzo c'è quello al litro o al chilo.
import { memo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { Foto } from '@/components/foto';
import { FiltroPillole } from '@/components/pillola/fila';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton, SkeletonPillole } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { prezzoInEuro } from '@/lib/prezzo';
import {
  dettagliProdotto,
  etichettaProdotto,
  prezzoPerUnita,
  useVetrina,
  type Prodotto,
} from '@/lib/salone/vetrina';
import { tema, useFinestra } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

/** Quanti prodotti si disegnano alla volta: gli altri si aggiungono scorrendo. */
const allaVolta = 12;
const spazio = tema.spazio.s;

/** 2 colonne, 3 da 600 punti, 4 da 900; una con il testo grande, o i nomi si spezzano a metà. */
function useTessere() {
  const finestra = useFinestra().larghezza;
  const inColonna = useInColonna() && finestra !== null;
  const [misurata, setMisurata] = useState<number | null>(null);
  // Nell'HTML statico del sito la finestra non si conosce: vale un telefono.
  const larghezza = misurata ?? (finestra ?? 390) - 2 * tema.spazio.margineSchermata;
  const colonne =
    larghezza >= tema.larghezza.largaDa
      ? 4
      : larghezza >= tema.larghezza.mediaDa
        ? 3
        : inColonna
          ? 1
          : 2;
  return {
    lato: Math.max(0, Math.floor((larghezza - spazio * (colonne - 1)) / colonne)),
    misura: (e: { nativeEvent: { layout: { width: number } } }) =>
      setMisurata(e.nativeEvent.layout.width),
  };
}

const stileGriglia = {
  flexDirection: 'row',
  flexWrap: 'wrap',
  columnGap: spazio,
  rowGap: tema.spazio.l,
  width: '100%',
} as const;

export function Vetrina({ onIndietro }: { onIndietro: () => void }) {
  const lettura = useVetrina();
  const { lato, misura } = useTessere();
  const [scelto, setScelto] = useState<string | null>(null);
  const [quanti, setQuanti] = useState(allaVolta);
  const vista = useRef({ y: 0, altezza: useWindowDimensions().height, fine: 0 });
  const { data } = lettura;
  // Un reparto rimasto senza prodotti sparisce dai filtri: si torna a "Tutti".
  const reparto = data?.reparti.some((r) => r.id === scelto) ? scelto : null;
  const prodotti = data?.prodotti.filter((p) => reparto === null || p.repartoId === reparto);
  const totale = prodotti?.length ?? 0;

  // Si guarda a ogni scorrimento e ogni volta che la griglia cresce: su uno schermo grande i primi
  // possono non bastare a riempirlo, e senza scorrere non arriverebbero gli altri.
  const aggiungiSeServe = () => {
    const { y, altezza, fine } = vista.current;
    if (y + 2 * altezza >= fine) setQuanti((q) => (q < totale ? q + allaVolta : q));
  };

  return (
    <SchermataTestata
      testID="vetrina"
      etichetta="Home"
      onIndietro={onIndietro}
      titolo="In vetrina."
      frase="I prodotti che usiamo e vendiamo. Si comprano in salone."
      tipo="contenuto"
      onScorri={(y, altezza) => {
        vista.current = { ...vista.current, y, altezza };
        aggiungiSeServe();
      }}
    >
      {data ? (
        <FiltroPillole
          nome="Reparto"
          tutti="Tutti"
          voci={data.reparti}
          scelta={reparto}
          onScegli={setScelto}
          testID="filtro-reparto"
        />
      ) : lettura.isError ? null : (
        <SkeletonPillole />
      )}
      {lettura.isError ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-vetrina" />
      ) : null}
      {prodotti && totale > 0 ? (
        <View
          testID="prodotti"
          onLayout={(e) => {
            misura(e);
            vista.current.fine = e.nativeEvent.layout.y + e.nativeEvent.layout.height;
            aggiungiSeServe();
          }}
          style={stileGriglia}
        >
          {prodotti.slice(0, quanti).map((p) => (
            <TesseraProdotto key={p.id} prodotto={p} lato={lato} />
          ))}
        </View>
      ) : prodotti ? (
        <Testo colore="testoSecondario" testID="vetrina-vuota">
          I prodotti arrivano presto.
        </Testo>
      ) : lettura.isError ? null : (
        <GruppoSkeleton etichetta="Caricamento dei prodotti">
          <View testID="attesa-vetrina" onLayout={misura} style={stileGriglia}>
            {Array.from({ length: 6 }, (_, n) => (
              <View key={n} style={{ width: lato, gap: tema.spazio.xs }}>
                <Skeleton altezza={lato} raggio="controllo" />
                <Skeleton larghezza="80%" altezza={tema.spazio.m} />
                <Skeleton larghezza="40%" altezza={tema.spazio.l} />
              </View>
            ))}
          </View>
        </GruppoSkeleton>
      )}
    </SchermataTestata>
  );
}

const TesseraProdotto = memo(function TesseraProdotto({
  prodotto: p,
  lato,
}: {
  prodotto: Prodotto;
  lato: number;
}) {
  const dettagli = dettagliProdotto(p);
  const perUnita = prezzoPerUnita(p.prezzoCentesimi, p.quantita, p.unita);
  return (
    <View
      accessible
      // Sul sito un nome si dà solo a un elemento con un ruolo.
      role="group"
      accessibilityLabel={etichettaProdotto(p)}
      testID={`prodotto-${p.id}`}
      style={{ width: lato, gap: tema.spazio.xs }}
    >
      <Foto percorso={p.foto} larghezza={lato} style={{ borderRadius: tema.raggio.controllo }} />
      <View>
        <Testo stile="riga">{p.nome}</Testo>
        {dettagli ? (
          <Testo stile="secondario" colore="testoSecondario">
            {dettagli}
          </Testo>
        ) : null}
      </View>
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
    </View>
  );
});

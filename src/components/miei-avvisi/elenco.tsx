// "Novità dal salone": gli avvisi ricevuti, dal più recente. Il testo si legge già qui, quindi aprire l'elenco segna letti
// quelli mostrati; finché si resta sulla schermata tengono il punto oro, per sapere quali erano nuovi.
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Card } from '@/components/card';
import { ErroreSezione } from '@/components/errore-sezione';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useAdessoDelGiorno } from '@/lib/gestionale/adesso';
import {
  giornoSconto,
  quandoArrivato,
  scontoValido,
  useMieiAvvisi,
  useSegnaLetti,
  type AvvisoRicevuto,
} from '@/lib/miei-avvisi';
import { useProfilo } from '@/lib/profilo';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

type Props = { onIndietro: () => void; onApri: (id: string) => void; onScelte: () => void };

export function ElencoMieiAvvisi({ onIndietro, onApri, onScelte }: Props) {
  const miei = useMieiAvvisi();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  const avvisi = miei.data?.avvisi;

  const daLeggere = (avvisi ?? []).filter((a) => !a.letto).map((a) => a.id);
  const inVista = useIsFocused();
  const { adesso } = useAdessoDelGiorno(fuso, inVista);
  useSegnaLetti(daLeggere, inVista);
  const [nuovi, setNuovi] = useState<readonly string[]>([]);
  // Fuori vista no: un avviso letto nel dettaglio, sopra questo elenco, non è più nuovo.
  const altri = inVista ? daLeggere.filter((id) => !nuovi.includes(id)) : [];
  if (altri.length > 0) setNuovi([...nuovi, ...altri]);

  const errore = (miei.isError && !avvisi) || (salone.isError && !fuso);
  return (
    <SchermataTestata
      testID="elenco-avvisi"
      etichetta="Home"
      onIndietro={onIndietro}
      titolo="Novità dal salone."
    >
      {errore ? (
        <ErroreSezione
          onRiprova={() => {
            void miei.refetch();
            if (!fuso) void salone.refetch();
          }}
          testID="errore-avvisi"
        />
      ) : !avvisi || !fuso ? (
        <Attesa />
      ) : avvisi.length === 0 ? (
        <Vuoto onScelte={onScelte} />
      ) : (
        <View style={{ gap: tema.spazio.s }}>
          {avvisi.map((a) => (
            <RigaNovita
              key={a.id}
              avviso={a}
              nuovo={nuovi.includes(a.id)}
              fuso={fuso}
              adesso={adesso}
              onPress={() => onApri(a.id)}
            />
          ))}
          <ScegliCosaRicevere onPress={onScelte} />
        </View>
      )}
    </SchermataTestata>
  );
}

/** Lo sconto in una riga: "15% di sconto, fino al 9 gennaio". */
function testoSconto(sconto: NonNullable<AvvisoRicevuto['sconto']>, valido: boolean): string {
  return valido
    ? `${sconto.percento}% di sconto, ${giornoSconto(sconto.finoAl, 'fino a')}`
    : 'Sconto scaduto';
}

/** Una frase per parte: il punto si aggiunge solo dove il testo non finisce già con un segno. */
function frasi(parti: (string | null)[]): string {
  return parti
    .filter((p) => p !== null)
    .map((p) => (/[.!?…]$/.test(p) ? p : `${p}.`))
    .join(' ');
}

function RigaNovita({
  avviso: a,
  nuovo,
  fuso,
  adesso,
  onPress,
}: {
  avviso: AvvisoRicevuto;
  nuovo: boolean;
  fuso: string;
  adesso: Date;
  onPress: () => void;
}) {
  const quando = quandoArrivato(a.arrivatoIl, fuso, adesso);
  const valido = a.sconto !== null && scontoValido(a.sconto.finoAl, fuso, adesso);
  const sconto = a.sconto ? testoSconto(a.sconto, valido) : null;
  return (
    <Card
      testID={`avviso-${a.id}`}
      onPress={onPress}
      etichetta={frasi([nuovo ? 'Nuovo' : null, a.titolo, a.testo, sconto, quando])}
      style={{ gap: tema.spazio.xs }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xs }}>
        {nuovo ? (
          <View
            testID={`nuovo-${a.id}`}
            style={{
              width: tema.spazio.xs,
              height: tema.spazio.xs,
              borderRadius: tema.spazio.xs / 2,
              backgroundColor: tema.colori.oro,
            }}
          />
        ) : null}
        <Testo stile="secondario">{quando}</Testo>
      </View>
      <Testo stile="riga">{a.titolo}</Testo>
      <Testo stile="secondario">{a.testo}</Testo>
      {sconto ? (
        <Testo stile="secondario" colore={valido ? 'oro' : 'testoSecondario'}>
          {sconto}
        </Testo>
      ) : null}
    </Card>
  );
}

/** Con "Offerte e sorprese" spento non arriverà niente: si dice, senza insistere. */
function Vuoto({ onScelte }: { onScelte: () => void }) {
  const profilo = useProfilo();
  if (profilo.data === undefined && !profilo.isError) return <Attesa righe={1} />;
  const spento = profilo.data?.consensoPromozioni === false;
  return (
    <View style={{ gap: tema.spazio.m }} testID="nessun-avviso">
      <Testo colore="testoSecondario">
        {spento
          ? 'Qui trovi le offerte e gli auguri del salone, se vuoi riceverli.'
          : 'Ancora nessuna novità. Qui trovi le offerte e gli auguri del salone.'}
      </Testo>
      <ScegliCosaRicevere onPress={onScelte} />
    </View>
  );
}

function ScegliCosaRicevere({ onPress }: { onPress: () => void }) {
  return (
    <AzioneTesto
      titolo="Scegli cosa ricevere"
      colore="oro"
      aFilo="sinistra"
      onPress={onPress}
      testID="scegli-avvisi"
    />
  );
}

/** Mentre si legge la sessione: la stessa testata dell'elenco. */
export function ElencoAvvisiSkeleton({ onIndietro }: { onIndietro: () => void }) {
  return (
    <SchermataTestata etichetta="Home" onIndietro={onIndietro} titolo="Novità dal salone.">
      <Attesa />
    </SchermataTestata>
  );
}

function Attesa({ righe = 3 }: { righe?: number }) {
  return (
    <GruppoSkeleton etichetta="Caricamento delle novità">
      <View style={{ gap: tema.spazio.s }} testID="attesa-avvisi">
        {Array.from({ length: righe }, (_, i) => (
          <Skeleton key={i} altezza={tema.misura.campo * 2} raggio="card" />
        ))}
      </View>
    </GruppoSkeleton>
  );
}

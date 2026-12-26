// Gli avvisi ricevuti, dal più recente. Il testo si legge già qui, quindi aprire l'elenco segna letti
// quelli mostrati; finché si resta sulla schermata tengono il punto oro, per sapere quali erano nuovi.
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { ErroreSezione } from '@/components/home/sezione';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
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
  useSegnaLetti(daLeggere, useIsFocused());
  const [nuovi, setNuovi] = useState<readonly string[]>([]);
  const altri = daLeggere.filter((id) => !nuovi.includes(id));
  if (altri.length > 0) setNuovi([...nuovi, ...altri]);

  const errore = (miei.isError && !avvisi) || (salone.isError && !fuso);
  return (
    <SchermataTestata
      testID="elenco-avvisi"
      etichetta="Per te"
      onIndietro={onIndietro}
      titolo="Avvisi."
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
            <Riga
              key={a.id}
              avviso={a}
              nuovo={nuovi.includes(a.id)}
              fuso={fuso}
              onPress={() => onApri(a.id)}
            />
          ))}
          <AzioneTesto titolo="Scegli cosa ricevere" onPress={onScelte} testID="scegli-avvisi" />
        </View>
      )}
    </SchermataTestata>
  );
}

/** Lo sconto in una riga: "15% di sconto, fino al 9 gennaio". */
function testoSconto(sconto: NonNullable<AvvisoRicevuto['sconto']>, fuso: string): string {
  return scontoValido(sconto.finoAl, fuso)
    ? `${sconto.percento}% di sconto, ${giornoSconto(sconto.finoAl, 'fino a')}`
    : 'Sconto scaduto';
}

function Riga({
  avviso: a,
  nuovo,
  fuso,
  onPress,
}: {
  avviso: AvvisoRicevuto;
  nuovo: boolean;
  fuso: string;
  onPress: () => void;
}) {
  const quando = quandoArrivato(a.arrivatoIl, fuso);
  const sconto = a.sconto ? testoSconto(a.sconto, fuso) : null;
  const valido = a.sconto !== null && scontoValido(a.sconto.finoAl, fuso);
  return (
    <Pressable
      testID={`avviso-${a.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[nuovo ? 'Nuovo' : null, a.titolo, a.testo, sconto, quando]
        .filter(Boolean)
        .join('. ')}
      style={({ pressed }) => ({
        gap: tema.spazio.xs,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.card,
        backgroundColor: tema.colori.superficie,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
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
    </Pressable>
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
          ? 'Qui trovi offerte e sorprese del salone, se vuoi riceverle.'
          : 'Ancora nessun avviso.'}
      </Testo>
      <AzioneTesto
        titolo="Scegli cosa ricevere"
        onPress={onScelte}
        style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
        testID="scegli-avvisi"
      />
    </View>
  );
}

function Attesa({ righe = 3 }: { righe?: number }) {
  return (
    <GruppoSkeleton etichetta="Caricamento degli avvisi">
      <View style={{ gap: tema.spazio.s }} testID="attesa-avvisi">
        {Array.from({ length: righe }, (_, i) => (
          <Skeleton key={i} altezza={tema.misura.campo * 2} raggio="card" />
        ))}
      </View>
    </GruppoSkeleton>
  );
}

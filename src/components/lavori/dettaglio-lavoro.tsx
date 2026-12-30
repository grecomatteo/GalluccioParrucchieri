// Una foto dei lavori intera (schermata 7): il tipo di taglio, chi l'ha fatto, quando, e "Prenota con
// Andrea". Una foto tolta o nascosta nel frattempo, o un id inventato, dice che non c'è più.
import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { Foto } from '@/components/foto';
import { EsitoPagina } from '@/components/intestazione/esito';
import { Intestazione } from '@/components/intestazione';
import { Pulsante } from '@/components/pulsante';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton, SkeletonTitolo } from '@/components/skeleton';
import { useSalone } from '@/lib/salone';
import {
  descrizioneFoto,
  giornoInFrase,
  testoPrenotaCon,
  useLavoro,
  type Lavoro,
} from '@/lib/salone/lavori';
import { tema } from '@/theme';

const etichetta = 'I nostri lavori';
/** Quanto schermo può prendere la foto: sotto si vede sempre che cos'è. */
const parteDiSchermo = 0.55;

export function DettaglioLavoro({
  id,
  onIndietro,
  onPrenota,
}: {
  /** L'id dell'indirizzo già controllato; null se non è un uuid. */
  id: string | null;
  onIndietro: () => void;
  onPrenota: (barbiere: string | null) => void;
}) {
  const lettura = useLavoro(id);
  const lavoro = lettura.data;

  if (lavoro) return <Contenuto lavoro={lavoro} onIndietro={onIndietro} onPrenota={onPrenota} />;
  if (id === null || lavoro === null) {
    return (
      <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
        <EsitoPagina
          titolo="Foto non trovata."
          azione={{ titolo: 'Vedi le altre', onPress: onIndietro }}
        >
          Questa foto non c’è più.
        </EsitoPagina>
      </SchermataTestata>
    );
  }
  if (!lettura.isError) return <DettaglioLavoroSkeleton onIndietro={onIndietro} />;
  return (
    <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-lavoro" />
    </SchermataTestata>
  );
}

export function DettaglioLavoroSkeleton({ onIndietro }: { onIndietro: () => void }) {
  return (
    <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
      <GruppoSkeleton etichetta="Caricamento della foto" style={{ gap: tema.spazio.m }}>
        <Skeleton altezza="auto" raggio="riga" style={{ aspectRatio: 4 / 5 }} />
        <SkeletonTitolo />
      </GruppoSkeleton>
    </SchermataTestata>
  );
}

function Contenuto({
  lavoro,
  onIndietro,
  onPrenota,
}: {
  lavoro: Lavoro;
  onIndietro: () => void;
  onPrenota: (barbiere: string | null) => void;
}) {
  const fuso = useSalone().data?.fuso ?? null;
  const finestra = useWindowDimensions();
  const [colonna, setColonna] = useState(
    Math.min(finestra.width - 2 * tema.spazio.margineSchermata, tema.larghezza.lettura),
  );
  const proporzione = lavoro.larghezza / lavoro.altezza;
  // Se all'altezza manca poco per riempire la colonna la si riempie: due punti in meno del pulsante
  // sotto sembrano un errore.
  const perAltezza = finestra.height * parteDiSchermo * proporzione;
  const larghezza = perAltezza >= colonna * 0.95 ? colonna : Math.round(perAltezza);
  const giorno = giornoInFrase(lavoro.creatoIl, fuso);
  return (
    <SchermataTestata
      testID="lavoro"
      etichetta={etichetta}
      onIndietro={onIndietro}
      piede={
        <Pulsante
          titolo={testoPrenotaCon(lavoro.barbiere?.nome)}
          onPress={() => onPrenota(lavoro.barbiere?.id ?? null)}
          testID="prenota-da-lavoro"
        />
      }
    >
      <View
        onLayout={(e) => setColonna(e.nativeEvent.layout.width)}
        style={{ width: '100%', gap: tema.spazio.m }}
      >
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={descrizioneFoto(lavoro, fuso)}
          style={{ width: larghezza, borderRadius: tema.raggio.riga, overflow: 'hidden' }}
        >
          <Foto percorso={lavoro.foto} larghezza={larghezza} proporzione={proporzione} />
        </View>
        <Intestazione titolo={`${lavoro.categoria || 'Un nostro lavoro'}.`}>
          {[lavoro.barbiere && `Fatto da ${lavoro.barbiere.nome}`, giorno]
            .filter(Boolean)
            .join(' · ')}
        </Intestazione>
      </View>
    </SchermataTestata>
  );
}

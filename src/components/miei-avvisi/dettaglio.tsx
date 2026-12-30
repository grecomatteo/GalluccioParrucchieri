// Un avviso ricevuto: il testo intero, lo sconto da mostrare in salone con la sua scadenza e il
// pulsante scelto dal proprietario. Si arriva anche da una notifica vecchia o di un altro account:
// l'avviso si cerca solo tra i propri, e se non c'è si dice.
import { useIsFocused } from 'expo-router';
import { View } from 'react-native';

import { CardEvidenziata } from '@/components/card-evidenziata';
import { ErroreSezione } from '@/components/errore-sezione';
import { EsitoPagina } from '@/components/intestazione/esito';
import { Pulsante } from '@/components/pulsante';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton, SkeletonTitolo } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useAdessoDelGiorno } from '@/lib/gestionale/adesso';
import {
  giornoSconto,
  quandoArrivato,
  scontoValido,
  useMieiAvvisi,
  useRileggiSeMancaAvviso,
  useSegnaLetti,
  type AzioneRicevuta,
} from '@/lib/miei-avvisi';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

const etichetta = 'Novità dal salone';
const nomeAzione: Record<AzioneRicevuta, string> = {
  prenota: 'Prenota',
  vetrina: 'Guarda la vetrina',
};

type Props = { id: string; onIndietro: () => void; onAzione: (azione: AzioneRicevuta) => void };

export function DettaglioMioAvviso({ id, onIndietro, onAzione }: Props) {
  const miei = useMieiAvvisi();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  const avviso = miei.data?.avvisi.find((a) => a.id === id);
  useRileggiSeMancaAvviso(miei, avviso !== undefined);
  const inVista = useIsFocused();
  const { adesso } = useAdessoDelGiorno(fuso, inVista);
  useSegnaLetti(avviso && !avviso.letto ? [id] : [], inVista);

  if ((miei.isError && !avviso) || (salone.isError && !fuso)) {
    return (
      <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
        <ErroreSezione
          onRiprova={() => {
            void miei.refetch();
            if (!fuso) void salone.refetch();
          }}
          testID="errore-avviso"
        />
      </SchermataTestata>
    );
  }
  if ((!avviso && (!miei.isFetchedAfterMount || miei.isFetching)) || !fuso) {
    return <DettaglioAvvisoSkeleton onIndietro={onIndietro} />;
  }
  if (!avviso) {
    return (
      <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
        <EsitoPagina
          titolo="Novità non trovata."
          azione={{ titolo: 'Vedi le altre novità', onPress: onIndietro }}
        >
          Non c’è più, o non è tra le tue.
        </EsitoPagina>
      </SchermataTestata>
    );
  }
  const { azione, sconto } = avviso;
  return (
    <SchermataTestata
      testID="dettaglio-avviso"
      etichetta={etichetta}
      onIndietro={onIndietro}
      titolo={avviso.titolo}
      frase={<Testo stile="secondario">{quandoArrivato(avviso.arrivatoIl, fuso, adesso)}</Testo>}
      piede={
        azione ? (
          <Pulsante
            titolo={nomeAzione[azione]}
            onPress={() => onAzione(azione)}
            testID="azione-avviso"
          />
        ) : undefined
      }
    >
      <Testo>{avviso.testo}</Testo>
      {!sconto ? null : scontoValido(sconto.finoAl, fuso, adesso) ? (
        <CardEvidenziata
          testID="sconto-valido"
          etichetta="Sconto sul prossimo taglio"
          titolo={`${sconto.percento}%`}
          sottotitolo={`Mostra questa pagina in salone ${giornoSconto(sconto.finoAl, 'entro')}.`}
        />
      ) : (
        <Testo colore="testoSecondario" testID="sconto-scaduto">
          {`Lo sconto del ${sconto.percento}% valeva ${giornoSconto(sconto.finoAl, 'fino a')}.`}
        </Testo>
      )}
    </SchermataTestata>
  );
}

export function DettaglioAvvisoSkeleton({ onIndietro }: { onIndietro: () => void }) {
  return (
    <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
      <GruppoSkeleton etichetta="Caricamento della novità">
        <View style={{ gap: tema.spazio.m }} testID="attesa-avviso">
          <SkeletonTitolo larghezza="70%" />
          <Skeleton altezza={tema.misura.campo} />
        </View>
      </GruppoSkeleton>
    </SchermataTestata>
  );
}

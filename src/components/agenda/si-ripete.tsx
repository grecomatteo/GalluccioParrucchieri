// "Si ripete" nel nuovo appuntamento (schermata 28): la cadenza, fino a quando e le prossime date
// con l'esito che dà il server (libero, salta, occupato, fuori orario). Il giorno della settimana
// e l'ora sono quelli dell'appuntamento scelto; le date le calcola sempre il server, che crea solo
// quelle libere.
import { useState } from 'react';
import { View } from 'react-native';

import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import {
  confrontaDate,
  MiniCalendario,
  type DataCalendario,
  type Mese,
} from '@/components/mini-calendario';
import { leggiData, testoData } from '@/components/mini-calendario/mese';
import { Pillola } from '@/components/pillola';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo } from '@/components/testo';
import {
  cadenze,
  finoMassimo,
  nomeCadenza,
  riepilogoAnteprima,
  testoEsito,
  testoGiornoBreve,
  type AnteprimaSerie,
  type Cadenza,
} from '@/lib/gestionale';
import { nomeGiorno, type Giorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

export type PropsSceltaCadenza = {
  /** 1 = lunedì: il giorno dell'appuntamento scelto. */
  giornoSettimana: number;
  scelta: Cadenza | null;
  onScegli: (c: Cadenza | null) => void;
  /** Cambiando o rinnovando un fisso "Mai" non c'è: per fermarlo c'è "Ferma". */
  senzaMai?: boolean;
};

/** "Mai" e le quattro cadenze, con il giorno ("il giovedì") sotto. */
export function SceltaCadenza({
  giornoSettimana,
  scelta,
  onScegli,
  senzaMai = false,
}: PropsSceltaCadenza) {
  const giorno = `il ${nomeGiorno(giornoSettimana as Giorno).toLowerCase()}`;
  return (
    <GruppoScelte nome="Si ripete" style={{ gap: tema.spazio.s }}>
      {senzaMai ? null : (
        <RigaSelezionabile
          titolo="Mai"
          dettaglio="Solo questa volta"
          selezionata={scelta === null}
          onPress={() => onScegli(null)}
          testID="cadenza-mai"
        />
      )}
      {cadenze.map((c) => (
        <RigaSelezionabile
          key={c}
          titolo={nomeCadenza(c)}
          dettaglio={giorno}
          selezionata={scelta === c}
          onPress={() => onScegli(c)}
          testID={`cadenza-${c}`}
        />
      ))}
    </GruppoScelte>
  );
}

export type PropsSceltaFino = {
  /** AAAA-MM-GG: la prima data della serie, e la fine scelta. */
  primo: string;
  fino: string;
  /** L'anno di adesso, per scrivere l'anno solo quando serve. */
  anno: number;
  onScegli: (giorno: string) => void;
};

/** Il calendario della fine: dalla prima data a dodici mesi dopo (T3-07). */
export function SceltaFino({ primo, fino, anno, onScegli }: PropsSceltaFino) {
  const dal = leggiData(primo) as DataCalendario;
  const al = leggiData(finoMassimo(primo)) as DataCalendario;
  const scelto = leggiData(fino);
  const [mese, setMese] = useState<Mese>(() => ({
    anno: (scelto ?? dal).anno,
    mese: (scelto ?? dal).mese,
  }));
  return (
    <View style={{ gap: tema.spazio.m }}>
      <MiniCalendario
        testID="fino-calendario"
        mese={mese}
        oggi={dal}
        selezionato={scelto}
        onCambiaMese={setMese}
        onSeleziona={(g) => onScegli(testoData(g))}
        ammesso={(g) => confrontaDate(g, dal) >= 0 && confrontaDate(g, al) <= 0}
        grande
      />
      <Testo stile="secondario">
        {`Al massimo fino a ${testoGiornoBreve(testoData(al), anno)}: dieci giorni prima della fine il dettaglio propone di rinnovare.`}
      </Testo>
    </View>
  );
}

/** Quante date si vedono prima di "Mostra tutte". */
export const dateVisibili = 6;

export type PropsProssimeDate = {
  lettura: {
    data: AnteprimaSerie | undefined;
    isError: boolean;
    isPlaceholderData: boolean;
    refetch: () => unknown;
  };
  barbiere: string;
  ora: string;
  anno: number;
};

/**
 * "Le prossime date": il riepilogo dei conteggi, poi le date con l'esito. Mentre arriva
 * un'anteprima nuova restano quelle di prima, attenuate; la prima volta uno skeleton.
 */
export function ProssimeDate({ lettura, barbiere, ora, anno }: PropsProssimeDate) {
  const [tutte, setTutte] = useState(false);
  const a = lettura.data;
  return (
    <View style={{ gap: tema.spazio.s }} testID="prossime-date">
      <Etichetta>Le prossime date</Etichetta>
      {lettura.isError && !a ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="anteprima-errore" />
      ) : !a ? (
        <GruppoSkeleton etichetta="Caricamento delle date" style={{ gap: tema.spazio.s }}>
          <Skeleton altezza={tema.spazio.m} larghezza="55%" />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} altezza={tema.misura.areaToccabileMinima} larghezza="100%" />
          ))}
        </GruppoSkeleton>
      ) : (
        <View
          style={{
            gap: tema.spazio.xs,
            opacity: lettura.isPlaceholderData ? tema.opacita.disattivato : 1,
          }}
        >
          <Testo stile="secondario" colore="testo" testID="riepilogo-date">
            {riepilogoAnteprima(a)}
          </Testo>
          <View>
            {(tutte ? a.date : a.date.slice(0, dateVisibili)).map((d, i, righe) => {
              const esito = testoEsito(d, barbiere);
              const quando = `${testoGiornoBreve(d.giorno, anno)} · ${ora}`;
              return (
                <View
                  key={d.giorno}
                  accessible
                  accessibilityLabel={`${quando}: ${esito.testo}`}
                  testID={`data-${d.giorno}`}
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    columnGap: tema.spazio.m,
                    rowGap: tema.spazio.xxs,
                    paddingVertical: tema.spazio.s,
                    borderBottomWidth: i < righe.length - 1 ? 1 : 0,
                    borderBottomColor: tema.colori.bordo,
                  }}
                >
                  <Testo stile="riga" cifreFisse>
                    {quando}
                  </Testo>
                  <Testo
                    stile="secondario"
                    colore={
                      esito.tono === 'libero'
                        ? 'testoSecondario'
                        : esito.tono === 'avviso'
                          ? 'oro'
                          : 'testo'
                    }
                  >
                    {esito.testo}
                  </Testo>
                </View>
              );
            })}
          </View>
          {a.date.length > dateVisibili ? (
            <Pillola
              titolo={tutte ? 'Mostra meno date' : `Mostra tutte le ${a.date.length} date`}
              onPress={() => setTutte((t) => !t)}
              style={{ alignSelf: 'flex-start' }}
              testID="tutte-le-date"
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

// "Foto dei lavori" (schermata 43): tutte le foto, anche quelle nascoste, dalla più recente. La prima
// tessera apre la pubblicazione. Solo il proprietario; senza rete si guarda e basta.
import { router } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';

import { AzioneTesto } from '@/components/azione-testo';
import { Intestazione } from '@/components/intestazione';
import { Testo } from '@/components/testo';
import {
  descrizioneLavoro,
  testoTotaleLavori,
  unisciLavori,
  useLavoriSalone,
  type LavoroSalone,
} from '@/lib/gestionale';
import { useSalone } from '@/lib/salone';

import { ElencoAGriglia } from './elenco-a-griglia';
import { TesseraFoto } from '@/components/foto/tessera';
import { stileAzioneTestata } from './griglia';

const tipi = () => router.push('/salone/foto/tipi');
const apri = (id: string) => router.push({ pathname: '/salone/foto/[id]', params: { id } });
const prima = {
  icona: 'fotocamera',
  etichetta: 'Aggiungi una foto',
  onPress: () => router.push('/salone/foto/nuova'),
} as const;

export function ElencoLavori() {
  const lettura = useLavoriSalone();
  const fuso = useSalone().data?.fuso ?? null;
  const pagine = lettura.data?.pages;
  const voci = useMemo(() => (pagine ? unisciLavori(pagine) : undefined), [pagine]);
  const totale = pagine?.[0]?.totale ?? null;
  const disegna = useCallback(
    (lavoro: LavoroSalone, lato: number) => <Tessera lavoro={lavoro} lato={lato} fuso={fuso} />,
    [fuso],
  );

  return (
    <ElencoAGriglia
      nome="lavori"
      voci={voci}
      disegna={disegna}
      prima={prima}
      attesa="Caricamento delle foto"
      inErrore={lettura.isError && !lettura.isFetchNextPageError}
      onRiprova={() => void lettura.refetch()}
      altre={{
        carica: () => {
          if (lettura.hasNextPage && !lettura.isFetching) void lettura.fetchNextPage();
        },
        inCorso: lettura.isFetchingNextPage,
        inErrore: lettura.isFetchNextPageError,
      }}
      testata={
        <>
          <Intestazione titolo="Foto dei lavori.">
            {totale ? (
              <Testo stile="secondario" testID="totale-lavori">
                {testoTotaleLavori(totale)}
              </Testo>
            ) : null}
            <Testo colore="testoSecondario">
              {totale === 0
                ? 'Ancora nessuna foto. Aggiungi la prima: i clienti vedono i vostri tagli prima di prenotare.'
                : 'Le vedono i clienti nell’app e sul sito, dalla più recente. Tocca una foto per cambiarla o toglierla.'}
            </Testo>
          </Intestazione>
          <AzioneTesto
            titolo="Tipi di taglio"
            colore="oro"
            onPress={tipi}
            style={stileAzioneTestata}
            testID="apri-tipi"
          />
        </>
      }
    />
  );
}

const Tessera = memo(function Tessera({
  lavoro,
  lato,
  fuso,
}: {
  lavoro: LavoroSalone;
  lato: number;
  fuso: string | null;
}) {
  return (
    <TesseraFoto
      lato={lato}
      foto={lavoro.foto}
      scritta={lavoro.barbiere}
      nascosta={!lavoro.visibile}
      etichetta={descrizioneLavoro(lavoro, fuso)}
      onPress={() => apri(lavoro.id)}
      testID={`lavoro-${lavoro.id}`}
    />
  );
});

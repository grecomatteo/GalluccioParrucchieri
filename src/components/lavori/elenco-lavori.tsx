// "I nostri lavori" (schermata 6): le foto dalla più recente, con i filtri per tipo di taglio e
// barbiere. In basso l'unica azione, prenotare: con il barbiere scelto, se se n'è scelto uno. La
// vede anche chi non è entrato.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { FiltroPillole } from '@/components/pillola/fila';
import { Pulsante } from '@/components/pulsante';
import { SchermataTestata } from '@/components/schermata-testata';
import { SkeletonPillole } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useSalone } from '@/lib/salone';
import { testoPrenotaCon, unisciPagine, useLavori, type FiltroLavori } from '@/lib/salone/lavori';
import type { VoceFiltro } from '@/lib/salone/righe';
import { tema } from '@/theme';

import { GrigliaSfalsata, GrigliaSfalsataSkeleton, type Vista } from './griglia-sfalsata';

type Filtri = { categorie: VoceFiltro[]; barbieri: VoceFiltro[] };
const senzaFiltri: FiltroLavori = { categoria: null, barbiere: null };

export function ElencoLavori({
  onIndietro,
  onApri,
  onPrenota,
}: {
  onIndietro: () => void;
  onApri: (id: string) => void;
  onPrenota: (barbiere: string | null) => void;
}) {
  const [filtro, setFiltro] = useState(senzaFiltri);
  const lettura = useLavori(filtro);
  const fuso = useSalone().data?.fuso ?? null;
  const pagine = lettura.data?.pages;
  const lavori = useMemo(() => (pagine ? unisciPagine(pagine) : null), [pagine]);

  // Mentre arrivano le foto di un altro filtro, o se non arrivano, i filtri restano quelli di prima.
  const prima = pagine?.[0];
  const [filtri, setFiltri] = useState<Filtri | null>(prima ?? null);
  if (prima && prima !== filtri) setFiltri(prima);

  const finestra = useWindowDimensions().height;
  const [vista, setVista] = useState<Vista>({ y: 0, altezza: finestra });
  const scorri = useCallback((y: number, altezza: number) => {
    // A quarti di schermo: poche tessere nuove per volta, e non un disegno a ogni evento.
    const passo = Math.max(1, altezza / 4);
    const arrotondata = Math.max(0, Math.floor(y / passo) * passo);
    setVista((v) =>
      v.y === arrotondata && v.altezza === altezza ? v : { y: arrotondata, altezza },
    );
  }, []);

  // Le altre foto si chiedono uno schermo prima di arrivarci. Si ripete anche senza scorrere, se la
  // prima pagina non riempie uno schermo grande; dopo un errore aspetta "Riprova".
  const [fine, setFine] = useState<number | null>(null);
  const { fetchNextPage } = lettura;
  const servonoAltre =
    fine !== null &&
    vista.y + 2.5 * vista.altezza >= fine &&
    lettura.hasNextPage &&
    !lettura.isFetching &&
    !lettura.isFetchNextPageError;
  useEffect(() => {
    if (servonoAltre) void fetchNextPage();
  }, [servonoAltre, fetchNextPage]);

  const conFiltro = filtro.categoria !== null || filtro.barbiere !== null;
  const barbiere = filtri?.barbieri.find((b) => b.id === filtro.barbiere) ?? null;

  return (
    <SchermataTestata
      testID="lavori"
      etichetta="Home"
      onIndietro={onIndietro}
      titolo="I nostri lavori."
      tipo="contenuto"
      onScorri={scorri}
      piede={
        <Pulsante
          titolo={testoPrenotaCon(barbiere?.nome)}
          onPress={() => onPrenota(barbiere?.id ?? null)}
          testID="prenota-da-lavori"
        />
      }
    >
      {filtri && (filtri.categorie.length > 0 || filtri.barbieri.length > 0 || conFiltro) ? (
        <View style={{ gap: tema.spazio.xs }}>
          <FiltroPillole
            nome="Tipo di taglio"
            tutti="Tutti"
            voci={filtri.categorie}
            scelta={filtro.categoria}
            onScegli={(categoria) => setFiltro((f) => ({ ...f, categoria }))}
            testID="filtro-tipo"
          />
          <FiltroPillole
            nome="Barbiere"
            tutti="Tutti i barbieri"
            voci={filtri.barbieri}
            scelta={filtro.barbiere}
            onScegli={(id) => setFiltro((f) => ({ ...f, barbiere: id }))}
            testID="filtro-barbiere"
          />
        </View>
      ) : filtri || lettura.isError ? null : (
        <View style={{ gap: tema.spazio.xs }}>
          <SkeletonPillole />
          <SkeletonPillole />
        </View>
      )}
      {lettura.isError && (!lavori || !lettura.isFetchNextPageError) ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-lavori" />
      ) : null}
      {lavori && lavori.length > 0 ? (
        <GrigliaSfalsata
          lavori={lavori}
          vista={vista}
          fuso={fuso}
          onApri={onApri}
          onAltezza={setFine}
        />
      ) : lavori ? (
        <View testID="lavori-vuoti" style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            {conFiltro
              ? 'Queste foto non ci sono più. Guarda le altre.'
              : 'Le prime foto arrivano presto.'}
          </Testo>
          {conFiltro ? (
            <Pulsante
              titolo="Vedi tutti"
              variante="secondario"
              onPress={() => setFiltro(senzaFiltri)}
            />
          ) : null}
        </View>
      ) : lettura.isError ? null : (
        <GrigliaSfalsataSkeleton testID="attesa-lavori" />
      )}
      {lettura.isFetchNextPageError ? (
        <ErroreSezione onRiprova={() => void fetchNextPage()} testID="errore-altri-lavori" />
      ) : lettura.isFetchingNextPage ? (
        <GrigliaSfalsataSkeleton />
      ) : null}
    </SchermataTestata>
  );
}

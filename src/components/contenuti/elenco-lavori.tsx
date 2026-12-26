// "Foto dei lavori" (schermata 43): tutte le foto, anche quelle nascoste, dalla più recente. La prima
// tessera apre la pubblicazione. Solo il proprietario; senza rete si guarda e basta.
import { router } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';
import { FlatList, Platform, View, type ListRenderItemInfo } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { ErroreSezione } from '@/components/home/sezione';
import { GruppoSkeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { useMargineInAlto } from '@/components/zona-sicura';
import {
  descrizioneLavoro,
  testoSenzaReteContenuti,
  testoTotaleLavori,
  unisciLavori,
  useLavoriSalone,
  useSoloLettura,
  type LavoroSalone,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { GrigliaSkeleton, TesseraAggiungi, TesseraFoto, useGriglia } from './griglia';

type Voce = LavoroSalone | 'aggiungi';
const chiave = (v: Voce) => (v === 'aggiungi' ? v : v.id);
const aggiungi = () => router.push('/salone/foto/nuova');
const tipi = () => router.push('/salone/foto/tipi');
const apri = (id: string) => router.push({ pathname: '/salone/foto/[id]', params: { id } });

export function ElencoLavori() {
  const lettura = useLavoriSalone();
  const soloLettura = useSoloLettura();
  const fuso = useSalone().data?.fuso ?? null;
  const inAlto = useMargineInAlto();
  const spazioSotto = useSpazioSottoIlMenu();
  const { colonne, lato, misura } = useGriglia();
  const pagine = lettura.data?.pages;
  const voci = useMemo<Voce[]>(
    () => (pagine ? ['aggiungi', ...unisciLavori(pagine)] : []),
    [pagine],
  );
  const totale = pagine?.[0]?.totale ?? null;

  const disegna = useCallback(
    ({ item }: ListRenderItemInfo<Voce>) =>
      item === 'aggiungi' ? (
        <TesseraAggiungi
          lato={lato}
          icona="fotocamera"
          etichetta="Aggiungi una foto"
          onPress={aggiungi}
        />
      ) : (
        <Tessera lavoro={item} lato={lato} fuso={fuso} />
      ),
    [lato, fuso],
  );
  const altre = useCallback(() => {
    if (lettura.hasNextPage && !lettura.isFetching) void lettura.fetchNextPage();
  }, [lettura]);

  return (
    <View
      onLayout={misura}
      style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: inAlto }}
    >
      <FlatList
        // Il numero di colonne non si cambia a lista montata (rotazione, finestra allargata).
        key={colonne}
        testID="elenco-lavori"
        data={voci}
        numColumns={colonne}
        // Durante il caricamento non c'è niente da toccare: sul sito la zona che scorre si raggiunge
        // comunque con Tab (WCAG 2.1.1).
        tabIndex={Platform.OS === 'web' && !pagine ? 0 : undefined}
        keyExtractor={chiave}
        renderItem={disegna}
        initialNumToRender={6}
        windowSize={7}
        onEndReached={altre}
        onEndReachedThreshold={1}
        columnWrapperStyle={{ gap: tema.spazio.xs }}
        contentContainerStyle={{
          width: '100%',
          maxWidth: tema.larghezza.lettura,
          alignSelf: 'center',
          paddingHorizontal: tema.spazio.margineSchermata,
          paddingTop: tema.spazio.l,
          paddingBottom: spazioSotto + tema.spazio.l,
          gap: tema.spazio.xs,
        }}
        ListHeaderComponent={
          <View style={{ gap: tema.spazio.m, paddingBottom: tema.spazio.s }}>
            <View style={{ gap: tema.spazio.xs }}>
              {totale ? (
                <Etichetta testID="totale-lavori">{testoTotaleLavori(totale)}</Etichetta>
              ) : null}
              <Titolo livello="m">Foto dei lavori.</Titolo>
              <Testo colore="testoSecondario">
                {totale === 0
                  ? 'Ancora nessuna foto. Aggiungi la prima: i clienti vedono i vostri tagli prima di prenotare.'
                  : 'Le vedono i clienti nell’app e sul sito, dalla più recente. Tocca una foto per cambiarla o toglierla.'}
              </Testo>
              <AzioneTesto
                titolo="Tipi di taglio"
                colore="oro"
                onPress={tipi}
                style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
                testID="apri-tipi"
              />
            </View>
            {soloLettura ? (
              <AvvisoInLinea tipo="informazione">{testoSenzaReteContenuti}</AvvisoInLinea>
            ) : null}
            {lettura.isError && pagine && !lettura.isFetchNextPageError ? (
              <ErroreSezione onRiprova={() => void lettura.refetch()} testID="lavori-vecchi" />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          lettura.isError ? (
            <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-lavori" />
          ) : (
            <GruppoSkeleton etichetta="Caricamento delle foto">
              <View testID="attesa-lavori">
                <GrigliaSkeleton lato={lato} quante={colonne * 3} />
              </View>
            </GruppoSkeleton>
          )
        }
        ListFooterComponent={
          lettura.isFetchNextPageError ? (
            <ErroreSezione
              onRiprova={() => void lettura.fetchNextPage()}
              testID="errore-altri-lavori"
            />
          ) : lettura.isFetchingNextPage ? (
            <GruppoSkeleton etichetta="Caricamento di altre foto">
              <GrigliaSkeleton lato={lato} quante={colonne} />
            </GruppoSkeleton>
          ) : undefined
        }
      />
    </View>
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

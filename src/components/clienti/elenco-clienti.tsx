// L'elenco dei clienti (schermata 30): totale, ricerca, filtri e una riga per cliente, virtualizzata.
// Sul telefono è la schermata; dove c'è posto la colonna a sinistra della scheda (layout di Clienti).
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, View, type ListRenderItemInfo } from 'react-native';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { PilloleBarbieri } from '@/components/agenda/testata-agenda';
import { Avatar } from '@/components/avatar';
import { Campo } from '@/components/campo';
import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { Pillola } from '@/components/pillola';
import { Riga } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { useMargineInAlto, useSpazioInCima } from '@/components/zona-sicura';
import {
  filtriClienti,
  lunghezzaMassimaRicerca,
  rigaElenco,
  segnoElenco,
  servonoLeCifre,
  testoElencoVuoto,
  testoTotale,
  unisciClienti,
  useElencoClienti,
  type ClienteInElenco,
  type FiltroClienti,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

import { conFotocamera } from './lettore';

export type PropsElencoClienti = {
  attiva: boolean;
  /** In due colonne, il cliente aperto a destra (`null`: nessuno). In una colonna non si passa. */
  scelto?: string | null;
  onApri: (id: string) => void;
  onLeggiQr: () => void;
};

/** Sotto, un nome lungo si spezza: la scritta a destra va a capo e gli lascia la riga. */
const nomeMinimo = 140;

const chiave = (c: ClienteInElenco) => c.id;

export function ElencoClienti({ attiva, scelto, onApri, onLeggiQr }: PropsElencoClienti) {
  const [scritto, setScritto] = useState('');
  const [filtro, setFiltro] = useState<FiltroClienti>('tutti');
  const { lettura, cercato } = useElencoClienti(scritto, filtro, { attiva });
  const inAlto = useMargineInAlto();
  const inCima = useSpazioInCima();
  const spazioSotto = useSpazioSottoIlMenu();
  const pagine = lettura.data?.pages;
  const clienti = useMemo(() => (pagine ? unisciClienti(pagine) : null), [pagine]);
  const conTelefono = useMemo(
    () => servonoLeCifre(clienti ?? [], (c) => c.nome, cercato),
    [clienti, cercato],
  );
  const totale = pagine?.[0]?.totale ?? null;
  useAnnuncioSuIphone(totale === null ? null : testoTotale(totale));

  const altri = useCallback(() => {
    // Con i risultati di prima ancora sullo schermo la "pagina dopo" sarebbe quella sbagliata.
    if (!lettura.hasNextPage || lettura.isFetching || lettura.isPlaceholderData) return;
    void lettura.fetchNextPage();
  }, [lettura]);
  const riga = useCallback(
    ({ item }: ListRenderItemInfo<ClienteInElenco>) => (
      <RigaCliente
        cliente={item}
        conTelefono={conTelefono(item)}
        scelto={scelto === undefined ? undefined : item.id === scelto}
        onApri={onApri}
      />
    ),
    [scelto, onApri, conTelefono],
  );

  return (
    <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: inAlto }}>
      <FlatList
        testID="elenco-clienti"
        data={clienti ?? []}
        keyExtractor={chiave}
        renderItem={riga}
        extraData={scelto}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        windowSize={7}
        onEndReached={altri}
        // In altezze dello schermo: circa dieci righe su un telefono.
        onEndReachedThreshold={1}
        contentContainerStyle={{
          width: '100%',
          maxWidth: tema.larghezza.letturaConMargini,
          alignSelf: 'center',
          paddingHorizontal: tema.spazio.margineSchermata,
          paddingTop: inCima,
          paddingBottom: spazioSotto,
        }}
        ListHeaderComponent={
          <View style={{ gap: tema.spazio.m, paddingBottom: tema.spazio.s }}>
            <Intestazione
              titolo="Clienti."
              azione={
                <Pillola
                  titolo={conFotocamera ? 'Leggi QR' : 'Scrivi il codice'}
                  etichetta="Usa lo sconto di un cliente"
                  onPress={onLeggiQr}
                  testID="leggi-qr"
                />
              }
            >
              {/* Lo spazio tiene il posto del conteggio mentre si legge; senza nessuno lo dice già l'elenco. */}
              <Testo stile="secondario" accessibilityLiveRegion="polite" testID="clienti-totale">
                {totale === null || totale === 0 ? '\u00a0' : testoTotale(totale)}
              </Testo>
            </Intestazione>
            <Campo
              etichetta="Cerca un cliente"
              icona="cerca"
              placeholder="Nome, cognome o telefono"
              value={scritto}
              onChangeText={setScritto}
              autoCapitalize="words"
              autoComplete="off"
              autoCorrect={false}
              returnKeyType="search"
              maxLength={lunghezzaMassimaRicerca}
              testID="cerca-cliente"
            />
            <PilloleBarbieri
              nome="Filtro"
              barbieri={filtriClienti}
              scelto={filtro}
              onScegli={(id) => setFiltro(id as FiltroClienti)}
            />
            {lettura.isError && clienti && !lettura.isFetchNextPageError ? (
              <ErroreSezione onRiprova={() => void lettura.refetch()} testID="clienti-vecchi" />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          clienti ? (
            <Testo colore="testoSecondario" testID="clienti-vuoto">
              {testoElencoVuoto(cercato, filtro)}
            </Testo>
          ) : lettura.isError ? (
            <ErroreSezione onRiprova={() => void lettura.refetch()} testID="clienti-errore" />
          ) : (
            <RigheSkeleton quante={8} />
          )
        }
        ListFooterComponent={
          lettura.isFetchNextPageError ? (
            <ErroreSezione
              onRiprova={() => void lettura.fetchNextPage()}
              testID="clienti-altri-errore"
            />
          ) : lettura.isFetchingNextPage ? (
            <RigheSkeleton quante={2} />
          ) : undefined
        }
        style={{ opacity: lettura.isPlaceholderData ? tema.opacita.premuto : 1 }}
      />
    </View>
  );
}

const RigaCliente = memo(function RigaCliente({
  cliente,
  conTelefono,
  scelto,
  onApri,
}: {
  cliente: ClienteInElenco;
  /** Un altro cliente ha lo stesso nome: si distinguono dalle ultime cifre del telefono. */
  conTelefono: boolean;
  /** Assente quando la scheda si apre al posto dell'elenco: le righe hanno il filo tra loro. */
  scelto?: boolean;
  onApri: (id: string) => void;
}) {
  // Con il testo grande la scritta a destra va sotto e l'avatar sparisce: il posto è del nome.
  const inColonna = useInColonna();
  const segno = segnoElenco(cliente);
  const sotto = rigaElenco(cliente, conTelefono);
  return (
    <Riga
      testID={`cliente-${cliente.id}`}
      etichetta={[cliente.nome, segno?.testo, sotto].filter(Boolean).join(', ')}
      onPress={() => onApri(cliente.id)}
      scelta={scelto}
      freccia={!inColonna}
      inizio={
        inColonna ? null : (
          <Avatar nome={cliente.nome} misura={tema.misura.avatarPiccolo} decorativo />
        )
      }
    >
      <View
        style={{
          flexDirection: inColonna ? 'column' : 'row',
          flexWrap: inColonna ? 'nowrap' : 'wrap',
          alignItems: inColonna ? 'stretch' : 'center',
          rowGap: tema.spazio.xxs,
          columnGap: tema.spazio.s,
        }}
      >
        <View
          style={{
            ...(inColonna ? null : { flexGrow: 1, flexShrink: 1, flexBasis: nomeMinimo }),
            gap: tema.spazio.xxs,
          }}
        >
          <Testo stile="riga">{cliente.nome}</Testo>
          <Testo stile="secondario">{sotto}</Testo>
        </View>
        {segno ? (
          <Testo stile="secondario" colore={segno.colore}>
            {segno.testo}
          </Testo>
        ) : null}
      </View>
    </Riga>
  );
});

function RigheSkeleton({ quante }: { quante: number }) {
  return (
    <GruppoSkeleton etichetta="Caricamento dei clienti" style={{ gap: tema.spazio.s }}>
      {Array.from({ length: quante }, (_, n) => (
        <Skeleton key={n} altezza={tema.misura.campo} raggio="riga" />
      ))}
    </GruppoSkeleton>
  );
}

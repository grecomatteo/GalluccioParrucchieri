// Agenda del salone: vista "Giorno" (schermate 22, 24, 25) e "Settimana" di un barbiere (23, da
// tablet e computer). Giorno, vista e barbiere stanno nell'indirizzo (`?giorno=AAAA-MM-GG`,
// `?vista=settimana`, `?barbiere=…`, anche dal mini calendario e dalle notifiche), così indietro e
// sito funzionano. Si aggiorna da sola (tempo reale, dal layout); un tocco su un blocco o una riga apre il
// dettaglio (`agenda/[id]`), il nuovo appuntamento arriva con la 16.
// I dati e le loro regole sono in src/lib/gestionale (vedi docs/guida/gestionale.md).
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentRef,
  type RefObject,
} from 'react';
import { Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import {
  ElencoAgenda,
  ElencoAgendaSkeleton,
  GrigliaGiorno,
  GrigliaSettimana,
  GrigliaSkeleton,
  ScorriGiorni,
  TestataAgenda,
} from '@/components/agenda';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/errore-sezione';
import { AvvisoGiornate } from '@/components/fine-giornata';
import { FilaPillole } from '@/components/pillola/fila';
import { diametroPulsanteNuovo, PulsanteNuovo } from '@/components/pulsante-nuovo';
import { Segmenti, type Segmento } from '@/components/segmenti';
import { GruppoSkeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useMargineInAlto, useSpazioInCima } from '@/components/zona-sicura';
import {
  grigliaDelGiorno,
  grigliaDellaSettimana,
  minutiNelGiorno,
  useAgenda,
  useAnnullati,
  useApriAppuntamento,
  useDettaglioAppuntamento,
  inizioDelloSpazio,
  useSoloLettura,
  type SpazioToccato,
} from '@/lib/gestionale';
import { useOggiNelSalone } from '@/lib/gestionale/adesso';
import { giornoDallaRotta, settimanaDi } from '@/lib/gestionale/giorni';
import { useLettoreSchermo } from '@/lib/lettore-schermo';
import { useSenzaIdDiTroppo } from '@/lib/navigazione/id-di-troppo';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { useRitornoDelFuoco } from '@/lib/navigazione/ritorno-del-fuoco';
import { adessoServer } from '@/lib/orologio';
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { parametroUuid } from '@/lib/prenotazione/parametri';
import { useRuolo } from '@/lib/ruolo';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';
import { tema, useLarghezza } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

export function generateMetadata() {
  return metadatiPrivati;
}

type Vista = 'giorno' | 'settimana' | 'elenco';

const viste: readonly Segmento<Vista>[] = [
  { valore: 'giorno', titolo: 'Giorno' },
  { valore: 'settimana', titolo: 'Settimana' },
  { valore: 'elenco', titolo: 'Elenco' },
];
// Sul telefono in verticale la settimana non sta: "Giorno · Elenco".
const visteCompatte = viste.filter((v) => v.valore !== 'settimana');

/**
 * Una colonna alla volta: sul telefono in verticale, e quando il testo ingrandito rende un tablet
 * stretto come un telefono (le colonne affiancate taglierebbero nomi e orari).
 */
function useCompatta(): boolean {
  const fascia = useLarghezza();
  const { width } = useWindowDimensions();
  const scala = useScalaTesto();
  return fascia === 'compatta' || width / scala < tema.larghezza.mediaDa;
}

/** La vista dell'indirizzo; senza, l'elenco con lo screen reader acceso, altrimenti il giorno. */
function vistaDa(valore: string | undefined, compatta: boolean, lettore: boolean | null): Vista {
  if (valore === 'elenco') return 'elenco';
  if (valore === 'settimana' && !compatta) return 'settimana';
  if (valore === 'giorno' || valore === 'settimana') return 'giorno';
  return lettore ? 'elenco' : 'giorno';
}

export default function Agenda() {
  const parametri = useLocalSearchParams<{
    giorno?: string;
    barbiere?: string;
    vista?: string;
    filtro?: string;
    apri?: string;
  }>();
  const attiva = useIsFocused();
  useSenzaIdDiTroppo();
  const vistaScorrevole = useRef<ComponentRef<typeof ScrollView>>(null);
  // Da tastiera, chiuso il dettaglio o il nuovo appuntamento, si torna dov'era il fuoco.
  const ricordaFuoco = useRitornoDelFuoco(attiva, vistaScorrevole);
  const compatta = useCompatta();
  const top = useMargineInAlto();
  const inCima = useSpazioInCima();
  const spazioSotto = useSpazioSottoIlMenu();
  const ruolo = useRuolo();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  // Cambia da solo a mezzanotte: l'agenda lasciata aperta di notte passa al giorno nuovo.
  const oggi = useOggiNelSalone(fuso, attiva);
  const giorno = giornoDallaRotta(parametri.giorno) ?? oggi;
  // Dal tocco su un avviso dello staff: giorno e barbiere dell'appuntamento.
  const daAprire = parametroUuid(parametri.apri);
  const letturaDaAprire = useDettaglioAppuntamento(daAprire, { attiva: false });
  useApriAppuntamento(parametri.apri, daAprire, fuso, letturaDaAprire);
  // La settimana di un barbiere non sta sul telefono in verticale: lì l'indirizzo con
  // `vista=settimana` (da un tablet, o girando il telefono) mostra il giorno.
  const lettore = useLettoreSchermo();
  const vista = vistaDa(parametri.vista, compatta, lettore);
  const settimana = vista === 'settimana';
  const elenco = vista === 'elenco';
  const giorni = useMemo(() => (giorno ? settimanaDi(giorno) : []), [giorno]);
  const dal = settimana ? giorni[0] : giorno;
  const quantiGiorni = settimana ? 7 : 1;

  const lettura = useAgenda(dal ? { dal, giorni: quantiGiorni } : null, { attiva });
  // Un cambio fatto altrove (un cliente che prenota, un collega) rilegge subito il giorno toccato:
  // il canale lo tiene il layout dell'agenda, acceso anche con il dettaglio aperto sopra.
  // Durante il cambio di giorno (o di vista) la lettura vecchia resta come segnaposto: qui vale
  // solo quella del periodo mostrato, altrimenti si vedrebbero per un attimo i dati di ieri.
  const agenda =
    lettura.data?.dal === dal && lettura.data?.giorni === quantiGiorni ? lettura.data : undefined;
  const soloLettura = useSoloLettura();

  // Il barbiere della colonna sul telefono e della settimana: quello dell'indirizzo, poi il
  // proprio, poi il primo.
  const mio = ruolo.stato === 'staff' ? ruolo.ruolo.barbiereId : null;
  const barbieri = agenda?.barbieri;
  const scelto = useMemo(() => {
    if (!barbieri || barbieri.length === 0) return null;
    const ids = barbieri.map((b) => b.id);
    for (const id of [parametri.barbiere, mio]) if (id && ids.includes(id)) return id;
    return ids[0] ?? null;
  }, [barbieri, parametri.barbiere, mio]);
  const mostrati = useMemo(() => (compatta && scelto ? [scelto] : undefined), [compatta, scelto]);

  // Il filtro dell'elenco: "tutti", "annullati" o un barbiere dell'agenda (altro = tutti).
  const filtro =
    parametri.filtro === 'annullati' ||
    (parametri.filtro && barbieri?.some((b) => b.id === parametri.filtro))
      ? parametri.filtro
      : 'tutti';
  const letturaAnnullati = useAnnullati(giorno, {
    attiva,
    abilitata: elenco && filtro === 'annullati',
  });
  const {
    data: datiAnnullati,
    isError: erroreAnnullati,
    refetch: rileggiAnnullati,
  } = letturaAnnullati;
  const annullati = useMemo(
    () => ({
      dati: datiAnnullati?.dal === giorno ? datiAnnullati.annullati : undefined,
      errore: erroreAnnullati,
      onRiprova: () => void rileggiAnnullati(),
    }),
    [datiAnnullati, erroreAnnullati, rileggiAnnullati, giorno],
  );
  const filtri = useMemo(
    () =>
      barbieri
        ? [
            { id: 'tutti', nome: 'Tutti' },
            ...barbieri.map((b) => ({ id: b.id, nome: b.nome })),
            { id: 'annullati', nome: 'Annullati' },
          ]
        : [],
    [barbieri],
  );
  // Sul telefono, nel giorno, "Tutti" prima dei barbieri apre l'elenco (specifica).
  const pilloleGiorno = useMemo(
    () => (barbieri ? [{ id: 'tutti', nome: 'Tutti' }, ...barbieri] : []),
    [barbieri],
  );

  const vaiAl = useCallback((nuovo: string) => router.setParams({ giorno: nuovo }), []);
  const sposta = useCallback(
    (verso: -1 | 1) => {
      if (giorno) router.setParams({ giorno: aggiungiGiorni(giorno, verso * quantiGiorni) });
    },
    [giorno, quantiGiorni],
  );
  const apriGiorno = useCallback(
    (nuovo: string) => router.setParams({ giorno: nuovo, vista: 'giorno' }),
    [],
  );
  const cambiaVista = useCallback((nuova: Vista) => router.setParams({ vista: nuova }), []);
  const apriAppuntamento = useCallback(
    (id: string) => {
      ricordaFuoco();
      router.push({ pathname: '/agenda/[id]', params: { id } });
    },
    [ricordaFuoco],
  );
  // Tocco su uno spazio vuoto della griglia: il nuovo appuntamento con barbiere e ora già scelti.
  // Un quarto d'ora già passato non fa niente; senza rete nemmeno (si legge e basta).
  const fusoAgenda = agenda?.fuso ?? null;
  const apriSpazio = useCallback(
    (spazio: SpazioToccato) => {
      if (!fusoAgenda) return;
      const inizio = inizioDelloSpazio(spazio, fusoAgenda, adessoServer());
      if (!inizio) return;
      ricordaFuoco();
      router.push({
        pathname: '/agenda/nuovo',
        params: { barbiere: spazio.barbiereId, inizio: inizio.toISOString() },
      });
    },
    [fusoAgenda, ricordaFuoco],
  );
  const suSpazio = soloLettura ? undefined : apriSpazio;
  // Il "+": il nuovo appuntamento parte dal barbiere della colonna (sul telefono) o della settimana.
  const barbiereNuovo = compatta || settimana ? scelto : null;
  const apriNuovo = useCallback(() => {
    ricordaFuoco();
    router.push({
      pathname: '/agenda/nuovo',
      params: barbiereNuovo ? { barbiere: barbiereNuovo } : {},
    });
  }, [barbiereNuovo, ricordaFuoco]);

  // Il conteggio della testata segue ciò che si vede: nel giorno sul telefono il barbiere della
  // colonna, nell'elenco filtrato quel barbiere, con "Annullati" gli annullati del giorno.
  const contato = elenco ? (filtro === 'tutti' ? null : filtro) : compatta ? scelto : null;
  // Il totale di un barbiere solo si dice per oggi e dopo, quando serve a dividersi i clienti: di
  // giorni passati, o di una settimana, misurerebbe quanto ha lavorato (art. 4 dello Statuto dei
  // lavoratori, T5-10).
  const senzaTotale =
    settimana ||
    (contato !== null && contato !== 'annullati' && giorno !== null && giorno < (oggi ?? ''));
  const quanti = senzaTotale
    ? undefined
    : !agenda
      ? // Con la lettura fallita non arriva nessun numero: niente sagoma che aspetta.
        lettura.isError
        ? undefined
        : null
      : elenco && filtro === 'annullati'
        ? annullati.dati
          ? annullati.dati.length
          : annullati.errore
            ? undefined
            : null
        : agenda.appuntamenti.filter(
            (a) => a.giorno === giorno && (contato === null || a.barbiereId === contato),
          ).length;

  // Dove comincia la griglia di oggi, per scorrere fino a un'ora prima di adesso.
  // L'elenco parte sempre dall'alto: le misure della griglia lì non valgono (0.3.0-P18).
  const griglia = useMemo(() => {
    if (!agenda || !oggi || elenco) return null;
    if (settimana) {
      if (!scelto || !giorni.includes(oggi)) return null;
      const g = grigliaDellaSettimana(agenda, scelto, giorni, oggi);
      return g.vuota ? null : { da: g.da, a: g.a };
    }
    if (giorno !== oggi) return null;
    const g = grigliaDelGiorno(agenda, oggi, mostrati);
    return g.vuota ? null : { da: g.da, a: g.a };
  }, [agenda, oggi, elenco, settimana, scelto, giorni, giorno, mostrati]);

  useDallAlto(vistaScorrevole, giorno ? `${vista}:${dal}:${elenco ? filtro : ''}` : null);
  const allaGriglia = useScorriAdesso(
    vistaScorrevole,
    griglia !== null && oggi ? `${vista}:${oggi}` : null,
    griglia,
    oggi,
    agenda?.fuso ?? null,
  );
  const margine = compatta ? tema.spazio.margineSchermata : tema.spazio.xl;

  return (
    <>
      <TitoloPagina titolo="Agenda" />
      <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: top }}>
        <ScrollView
          ref={vistaScorrevole}
          testID="agenda"
          tabIndex={Platform.OS === 'web' ? -1 : undefined}
          contentContainerStyle={{
            gap: tema.spazio.m,
            paddingTop: inCima,
            // Sotto l'ultima riga c'è posto per il "+", che non copre mai un blocco.
            paddingBottom: spazioSotto + diametroPulsanteNuovo + tema.spazio.m,
            paddingHorizontal: margine,
          }}
        >
          {giorno ? (
            <TestataAgenda
              giorno={giorno}
              oggi={oggi}
              quanti={quanti}
              annullati={elenco && filtro === 'annullati'}
              onGiorno={vaiAl}
              onSposta={sposta}
              compatta={compatta}
              settimana={settimana}
              viste={
                lettore === null && !parametri.vista ? null : (
                  <Segmenti
                    voci={compatta ? visteCompatte : viste}
                    scelto={vista}
                    onCambia={cambiaVista}
                    etichetta="Vista dell’agenda"
                    style={{ maxWidth: tema.larghezza.segmenti }}
                  />
                )
              }
            />
          ) : null}
          <AvvisoGiornate attiva={attiva} scelto={giornoDallaRotta(parametri.giorno)} />
          {elenco && barbieri ? (
            <FilaPillole
              nome="Filtro"
              voci={filtri}
              scelta={filtro}
              onScegli={(id) => router.setParams({ filtro: id })}
              testID="agenda-barbiere"
            />
          ) : (compatta || settimana) && barbieri && barbieri.length > 1 ? (
            <FilaPillole
              nome="Barbiere"
              voci={settimana ? barbieri : pilloleGiorno}
              scelta={scelto ?? undefined}
              onScegli={(id) =>
                router.setParams(
                  id === 'tutti' ? { vista: 'elenco', filtro: 'tutti' } : { barbiere: id },
                )
              }
              testID="agenda-barbiere"
            />
          ) : null}
          {soloLettura && agenda ? (
            <AvvisoInLinea tipo="informazione">
              Dati non aggiornati: controlla la connessione. Le modifiche sono ferme.
            </AvvisoInLinea>
          ) : null}
          <View testID="agenda-contenuto" onLayout={allaGriglia}>
            {lettura.isError && !agenda ? (
              <ErroreSezione onRiprova={() => void lettura.refetch()} testID="agenda-errore" />
            ) : salone.isError && !fuso ? (
              <ErroreSezione onRiprova={() => void salone.refetch()} testID="agenda-errore" />
            ) : !agenda || !giorno ? (
              elenco ? (
                <ElencoAgendaSkeleton />
              ) : (
                <GruppoSkeleton etichetta="Caricamento dell’agenda">
                  <GrigliaSkeleton colonne={compatta ? 1 : settimana ? 5 : 3} />
                </GruppoSkeleton>
              )
            ) : elenco ? (
              <ScorriGiorni attivo={compatta} onCambia={sposta}>
                <ElencoAgenda
                  agenda={agenda}
                  giorno={giorno}
                  filtro={filtro}
                  oggi={giorno === oggi}
                  attiva={attiva}
                  annullati={annullati}
                  onApri={apriAppuntamento}
                />
              </ScorriGiorni>
            ) : settimana ? (
              <GrigliaSettimana
                agenda={agenda}
                barbiere={scelto ?? ''}
                giorni={giorni}
                oggi={oggi}
                attiva={attiva}
                onApriGiorno={apriGiorno}
                onApriAppuntamento={apriAppuntamento}
                onSpazio={suSpazio}
                vuota={
                  <Testo stile="secondario" testID="agenda-chiuso">
                    Nessun orario e nessun appuntamento in questa settimana.
                  </Testo>
                }
              />
            ) : (
              <ScorriGiorni attivo={compatta} onCambia={sposta}>
                <GrigliaGiorno
                  agenda={agenda}
                  giorno={giorno}
                  barbieri={mostrati}
                  oggi={giorno === oggi}
                  passato={giorno < (oggi ?? '')}
                  attiva={attiva}
                  intestazioni={!compatta}
                  onApriAppuntamento={apriAppuntamento}
                  onSpazio={suSpazio}
                  vuota={
                    <Testo stile="secondario" testID="agenda-chiuso">
                      Il salone è chiuso: nessun orario e nessun appuntamento in questo giorno.
                    </Testo>
                  }
                />
              </ScorriGiorni>
            )}
          </View>
        </ScrollView>
        <PulsanteNuovo
          onPress={apriNuovo}
          disattivato={soloLettura}
          galleggia={{ inBasso: spazioSotto + tema.spazio.s, aDestra: margine }}
        />
      </View>
    </>
  );
}

/**
 * Un altro giorno, un'altra vista o un altro filtro cominciano dall'alto, con titolo e giorni in
 * vista: la pagina che scorre è una sola, e terrebbe la posizione del contenuto di prima. Non vale
 * per una rilettura né chiudendo un appuntamento: lì si resta dove si era.
 */
function useDallAlto(
  ref: RefObject<ComponentRef<typeof ScrollView> | null>,
  contenuto: string | null,
) {
  const prima = useRef(contenuto);
  useLayoutEffect(() => {
    if (prima.current === contenuto) return;
    // All'apertura il contenuto passa da niente a oggi: la pagina è già in alto.
    if (prima.current !== null) ref.current?.scrollTo({ y: 0, animated: false });
    prima.current = contenuto;
  }, [ref, contenuto]);
}

/**
 * All'apertura di oggi la griglia scorre piano fino a un'ora prima di adesso (a salone già chiuso
 * resta in alto), una volta per `chiave`
 * (vista e giorno): una rilettura ogni 60 secondi non sposta chi sta guardando un altro pezzo
 * della giornata.
 */
function useScorriAdesso(
  ref: RefObject<ComponentRef<typeof ScrollView> | null>,
  chiave: string | null,
  griglia: { da: number; a: number } | null,
  oggi: string | null,
  fuso: string | null,
) {
  const inizioGriglia = useRef<number | null>(null);
  const fatte = useRef(new Set<string>());
  const riduciMovimento = useReducedMotion();
  const scala = useScalaTesto();

  const scorri = useCallback(() => {
    if (!chiave || !griglia || !oggi || !fuso) return;
    if (fatte.current.has(chiave) || inizioGriglia.current === null) return;
    const adesso = minutiNelGiorno(adessoServer(), oggi, fuso);
    const minuto = (tema.agenda.quarto * scala) / 15;
    // A giornata finita non c'è un "adesso" da mostrare: si resta in alto, con titolo e giorni.
    const minuti = adesso >= griglia.a ? 0 : Math.max(0, adesso - 60 - griglia.da);
    fatte.current.add(chiave);
    if (minuti === 0) return;
    ref.current?.scrollTo({
      y: inizioGriglia.current + minuti * minuto,
      animated: !riduciMovimento,
    });
  }, [ref, chiave, griglia, oggi, fuso, scala, riduciMovimento]);

  useEffect(scorri, [scorri]);

  const onLayout = useCallback(
    (e: { nativeEvent: { layout: { y: number } } }) => {
      inizioGriglia.current = e.nativeEvent.layout.y;
      scorri();
    },
    [scorri],
  );
  return onLayout;
}

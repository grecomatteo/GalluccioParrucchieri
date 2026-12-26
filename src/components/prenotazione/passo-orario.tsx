// Passo 2 (schermate 11 e 12): "Con chi, quando?". In alto i barbieri che fanno il servizio, con
// "Chiunque" per primo. Con un barbiere: la card del primo posto libero, la striscia dei giorni
// che hanno almeno un orario (14 giorni alla volta, i successivi scorrendo) e gli orari divisi in
// mattina e pomeriggio. Con "Chiunque": i primi posti liberi di tutti e "Scegli tu giorno e ora".
// Scelto un orario, la barra in basso lo riassume e "Conferma" prenota.
// Con `spostando` è lo spostamento di un appuntamento (PR 9): stesso servizio, barbiere da
// cambiare se si vuole, gli orari letti "ignorando" il vecchio (che conta come libero) e
// "Sposta" chiama `sposta_appuntamento`; in alto la riga "Stai spostando: Gio 10 · 17:30".
// Tutte le date e le ore sono nel fuso del salone; gli orari si rileggono ogni minuto finché il
// passo è in vista e al ritorno in primo piano (src/lib/dati/client.ts).
import { useIsFocused, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, FlatList, PixelRatio, Platform, ScrollView, View } from 'react-native';

import { AvvisoAttesaLunga, useAttesaLunga } from '@/components/attesa-lunga';
import { AvvisoInLinea } from '@/components/avviso';
import { BarraRiepilogo } from '@/components/barra-riepilogo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Icona } from '@/components/icona';
import { ErroreSezione } from '@/components/home/sezione';
import { Pillola } from '@/components/pillola';
import { PrimoPosto } from '@/components/primo-posto';
import { Pulsante } from '@/components/pulsante';
import { RigaPostoLibero, RigaPostoLiberoSkeleton } from '@/components/riga-posto-libero';
import { SceltaBarbiere, SceltaBarbiereSkeleton } from '@/components/scelta-barbiere';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { GiorniSkeleton, TesseraGiorno } from '@/components/tessera-giorno';
import { OrariSkeleton, PostoVuoto, TesseraOrario } from '@/components/tessera-orario';
import { Etichetta, Testo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import {
  appuntamentoCheBlocca,
  giornoNumeroEOra,
  useMieiAppuntamenti,
  useSposta,
  type Appuntamento,
} from '@/lib/appuntamenti';
import { ricordaEsitoMostrato } from '@/lib/notifiche/tipi';
import { adessoServer } from '@/lib/orologio';
import {
  dataLocale,
  erroreDiPrenotazione,
  avvisoDentroIlLimite,
  dentroIlLimite,
  durateAllInizio,
  etichettaGiorno,
  etichettaOrario,
  orariDellePagine,
  postiDelGiorno,
  giornoEOraInFrase,
  quandoInFrase,
  quandoPostoLibero,
  raggruppaPerGiorno,
  testoDurata,
  useBarbieriServizi,
  useOrariLiberi,
  usePrenota,
  usePrimiPostiLiberi,
  useRegole,
  useServizi,
  type AzioneErrore,
  type ErrorePrenotazione,
  type GiornoLibero,
  type OrarioDelGiorno,
} from '@/lib/prenotazione';
import { collegamentiContatti, urlFoto, useBarbieri, useSalone, type Barbiere } from '@/lib/salone';
import { formattaOra, nomeMese, partiNelFuso, siglaGiorno } from '@/lib/salone/fuso';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

import { PannelloErrore, type PulsanteVedi } from './pannello-errore';
import { SchermataPasso } from './schermata-passo';

/** L'etichetta in alto del passo 2 quando sposta un appuntamento. */
export const etichettaSpostamento = 'Sposta';

/** Valore del parametro `barbiere` per "Chiunque". */
export const chiunque = 'chiunque';

/** Tre orari per riga; due con il testo ingrandito, perché "11:00" grande non sta in un terzo. */
const orariPerRiga = 3;
const orariPerRigaTestoGrande = 2;

const sceltaPersaTesto = 'L’orario che avevi scelto non è più libero: scegline un altro.';
const stessoOrarioTesto = 'È l’orario che hai già: scegline un altro.';

export type Prenotato = { id: string; barbiere: string; inizio: Date };

export type PropsPassoOrario = {
  servizio: string;
  /** Id del barbiere o `chiunque`; un id che non fa il servizio vale "Chiunque". */
  barbiere: string;
  onCambiaBarbiere: (barbiere: string) => void;
  onIndietro: () => void;
  /** Il servizio non c'è più (parametro sbagliato o spento dal salone): si torna al passo 1. */
  onServizioNonValido: () => void;
  onPrenotato: (p: Prenotato) => void;
  /** La sessione non vale più: si torna all'accesso. */
  onAccesso: () => void;
  /** Lo spostamento: l'appuntamento da spostare (prenotato e ancora modificabile). */
  spostando?: Appuntamento;
  /**
   * Spostamento rifiutato perché l'appuntamento non è più quello sullo schermo (annullato,
   * cambiato dal salone, oltre il limite): si torna al dettaglio, che si rilegge.
   */
  onAppuntamentoCambiato?: () => void;
  /**
   * "Vedi l'appuntamento" dopo un rifiuto per un altro appuntamento del cliente (stesso servizio
   * o stessa ora): l'id di quello che blocca, null se non si trova (si apre l'elenco).
   */
  onVediAppuntamento?: (id: string | null) => void;
};

type Scelta = { inizio: Date; barbieri: string[] };

/** true per l'orario dell'appuntamento che si sta spostando, con il suo stesso barbiere. */
function orarioDiAdesso(
  o: { barbiereId: string; inizio: Date },
  barbiere: string | undefined,
  inizio: number | undefined,
): boolean {
  return o.barbiereId === barbiere && o.inizio.getTime() === inizio;
}

function pixel(punti: number): number {
  return PixelRatio.getPixelSizeForLayoutSize(punti);
}

export function PassoOrario({
  servizio: idServizio,
  barbiere: parametroBarbiere,
  onCambiaBarbiere,
  onIndietro,
  onServizioNonValido,
  onPrenotato,
  onAccesso,
  spostando,
  onAppuntamentoCambiato,
  onVediAppuntamento,
}: PropsPassoOrario) {
  const inVista = useIsFocused();
  const servizi = useServizi();
  const barbieriServizi = useBarbieriServizi();
  const barbieriSalone = useBarbieri();
  const regole = useRegole();
  const prenotazioneNuova = usePrenota();
  const spostamento = useSposta();
  // Lo stato dell'invio, qualunque sia: "Conferma" in caricamento, scelta ferma.
  const prenotazione = spostando ? spostamento : prenotazioneNuova;
  // Mentre l'invio è in corso non si esce dal passo (freccia, tasto indietro di Android, gesto di
  // iPhone): uscendo, l'esito non arriverebbe mai alla schermata e il cliente non saprebbe se ha
  // prenotato. Il blocco si toglie prima di andare alla conferma.
  const attesaLunga = useAttesaLunga(prenotazione.isPending);
  const sbloccaUscita = usePreventRemove(prenotazione.isPending);
  // Gli appuntamenti del cliente per "Vedi l'appuntamento" (già in cache dal passo 1 e dalla Home,
  // si rileggono dopo ogni rifiuto); il salone per i contatti nei pannelli d'errore.
  const miei = useMieiAppuntamenti();
  const salone = useSalone();

  const servizio = servizi.data?.find((s) => s.id === idServizio);
  const chiFa = barbieriServizi.data?.get(idServizio);
  const servizioNonValido =
    servizi.data !== undefined &&
    barbieriServizi.data !== undefined &&
    (!servizio || (chiFa?.size ?? 0) === 0);

  useEffect(() => {
    if (servizioNonValido) onServizioNonValido();
  }, [servizioNonValido, onServizioNonValido]);

  // I barbieri del servizio nell'ordine del salone.
  const barbieri: Barbiere[] = useMemo(
    () => (barbieriSalone.data ?? []).filter((b) => chiFa?.has(b.id)),
    [barbieriSalone.data, chiFa],
  );
  const ordine = useMemo(() => barbieri.map((b) => b.id), [barbieri]);
  const nomi = useMemo(() => new Map(barbieri.map((b) => [b.id, b.nome])), [barbieri]);
  const foto = useMemo(
    () => new Map(barbieri.map((b) => [b.id, urlFoto(b.fotoPercorso, pixel(tema.misura.avatar))])),
    [barbieri],
  );
  const barbiere = chiFa?.has(parametroBarbiere) ? parametroBarbiere : null;
  // Un barbiere chiesto per nome (da "Riprenota") che non fa più il servizio o è disattivato: vale
  // "Chiunque", e lo si dice, così non sembra un errore dell'app. Spostando, solo se è il barbiere
  // dell'appuntamento (la frase lo nomina): un altro id nell'indirizzo vale "Chiunque" in silenzio.
  const barbiereNonDisponibile =
    chiFa !== undefined &&
    parametroBarbiere !== chiunque &&
    !chiFa.has(parametroBarbiere) &&
    (!spostando || parametroBarbiere === spostando.barbiere.id);

  const [calendarioConChiunque, setCalendarioConChiunque] = useState(false);
  const vistaPrimi = barbiere === null && !calendarioConChiunque;
  const [giorno, setGiorno] = useState<string | null>(null);
  const [scelta, setScelta] = useState<Scelta | null>(null);
  // La richiesta rifiutata per un altro appuntamento del cliente, per "Vedi l'appuntamento".
  const [rifiutata, setRifiutata] = useState<{
    codice: string;
    inizio: Date;
    durataMinuti: number;
  } | null>(null);
  const vedendo = useRef(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [errore, setErrore] = useState<ErrorePrenotazione | null>(null);
  const inviando = useRef(false);

  const fuso = regole.data?.fuso;
  const oreLimite = regole.data?.oreLimiteModifica;
  const pronti = servizio !== undefined && chiFa !== undefined && !servizioNonValido;
  // Spostando, il vecchio appuntamento non occupa il suo orario (il server lo controlla: solo un
  // appuntamento proprio e prenotato).
  // Dopo uno spostamento riuscito il vecchio è annullato: le letture che lo "ignorano" si
  // fermano, altrimenti, nel momento prima di lasciare il passo, ripartivano e il server le
  // rifiutava (report di prova 0.2.0, P8).
  const spostato = spostando !== undefined && spostamento.isSuccess;
  const richiesta =
    pronti && !spostato ? { servizio: idServizio, barbiere, ignora: spostando?.id ?? null } : null;
  // Con un barbiere scelto il primo posto è il primo orario del calendario: niente seconda lettura.
  // Durante l'invio niente riletture: arriverebbero al server a cosa fatta.
  const aggiorna = inVista && !prenotazione.isPending;
  const primi = usePrimiPostiLiberi(barbiere ? null : richiesta, { aggiorna });
  // Spostando, il proprio orario torna libero (si legge "ignorandolo") ma non è uno spostamento:
  // con lo stesso barbiere non si mostra, né fra gli orari né come primo posto libero.
  const inizioDiAdesso = spostando?.inizio.getTime();
  const barbiereDiAdesso = spostando?.barbiere.id;
  const orari = useOrariLiberi(vistaPrimi ? null : richiesta, regole.data, { aggiorna });

  // Con "Chiunque" e 60 giorni sono migliaia di orari: si raggruppano solo quando cambiano.
  const giorni: GiornoLibero[] = useMemo(
    () =>
      fuso && orari.data
        ? raggruppaPerGiorno(
            orariDellePagine(orari.data.pages).filter(
              (o) => !orarioDiAdesso(o, barbiereDiAdesso, inizioDiAdesso),
            ),
            fuso,
            ordine,
          )
        : [],
    [fuso, orari.data, ordine, barbiereDiAdesso, inizioDiAdesso],
  );
  // Spostando si apre il giorno dell'appuntamento: chi vuole solo cambiare ora non deve ritrovarlo
  // (prova della 0.2.0, P14). Se è oltre i giorni già letti (si prenota fino a 60 giorni, si legge
  // a blocchi) si leggono i blocchi dopo fino a lui; poi la scelta si fissa una volta, così non
  // cambia più da sola mentre il cliente scorre i giorni. Senza altri orari liberi quel giorno, il
  // primo giorno libero.
  const giornoDiAdesso = spostando && fuso ? dataLocale(spostando.inizio, fuso) : null;
  const giornoAperto = giorni.find((g) => g.chiave === giorno) ?? giorni[0] ?? null;
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = orari;
  const ultimoGiornoLetto = giorni.at(-1)?.chiave;
  const daCercareAvanti =
    giorno === null &&
    giornoDiAdesso !== null &&
    ultimoGiornoLetto !== undefined &&
    ultimoGiornoLetto < giornoDiAdesso &&
    hasNextPage;
  // La scelta si fissa mentre si disegna (non in un effetto: niente disegno in più).
  if (giorno === null && giornoDiAdesso !== null && giorni.length > 0 && !daCercareAvanti) {
    setGiorno(giorni.some((g) => g.chiave === giornoDiAdesso) ? giornoDiAdesso : giorni[0]!.chiave);
  }
  // Il numero di blocchi letti fra le dipendenze: un blocco vuoto non cambia i giorni, ma va
  // chiesto il successivo.
  const blocchiLetti = orari.data?.pages.length ?? 0;
  useEffect(() => {
    if (daCercareAvanti && !isFetchingNextPage) void fetchNextPage();
  }, [daCercareAvanti, isFetchingNextPage, fetchNextPage, blocchiLetti]);
  const primiOrdinati = useMemo(
    () =>
      [...(primi.data ?? [])]
        .filter((o) => !orarioDiAdesso(o, barbiereDiAdesso, inizioDiAdesso))
        .filter((o) => nomi.has(o.barbiereId))
        .sort((a, b) => a.inizio.getTime() - b.inizio.getTime()),
    [primi.data, nomi, barbiereDiAdesso, inizioDiAdesso],
  );

  // Il primo posto del barbiere scelto viene dal calendario: il riquadro compare insieme a giorni e
  // orari, che così non si spostano sotto il dito quando arriva una seconda lettura (0.3.0-P25).
  const primoDelBarbiere = useMemo(() => {
    if (!barbiere) return undefined;
    const o = giorni[0]?.mattina[0] ?? giorni[0]?.pomeriggio[0];
    return o && { inizio: o.inizio, barbiereId: barbiere };
  }, [barbiere, giorni]);

  // Un orario scelto che dopo una rilettura non è più libero si toglie, e lo si dice.
  const sceltaLibera =
    scelta === null ||
    (vistaPrimi
      ? // Dai primi posti: resta libero finché il primo posto di quel barbiere non è più tardi
        // (se si libera un posto prima, il suo resta libero lo stesso).
        primi.data === undefined ||
        primi.data.some(
          (o) =>
            o.barbiereId === scelta.barbieri[0] && o.inizio.getTime() <= scelta.inizio.getTime(),
        )
      : orari.data === undefined ||
        giorni.some((g) =>
          [...g.mattina, ...g.pomeriggio].some(
            (o) => o.inizio.getTime() === scelta.inizio.getTime(),
          ),
        ) ||
        // Preso dal "Primo posto libero": è ancora il primo, anche se il suo blocco non è letto.
        (primi.data ?? []).some((o) => o.inizio.getTime() === scelta.inizio.getTime()));
  // Scelta persa: si toglie durante il disegno (niente effetto né disegno in più con la scelta
  // vecchia) e lo si dice; non torna da sola se una rilettura successiva la ridà libera.
  if (scelta !== null && !sceltaLibera && !prenotazione.isPending) {
    setScelta(null);
    setAvviso(sceltaPersaTesto);
  }
  const sceltaValida = sceltaLibera ? scelta : null;
  // La durata di ogni barbiere libero all'orario scelto, dalle fini del server (0040: lo stesso
  // servizio può durare 30 minuti con un barbiere e 45 con un altro).
  const inizioScelto = sceltaValida?.inizio.getTime();
  const durateScelta = useMemo(
    () =>
      inizioScelto === undefined
        ? new Map<string, number>()
        : durateAllInizio(
            [...(orari.data ? orariDellePagine(orari.data.pages) : []), ...(primi.data ?? [])],
            new Date(inizioScelto),
          ),
    [orari.data, primi.data, inizioScelto],
  );
  /** Minuti dell'appuntamento con quel barbiere all'orario scelto (o del servizio, se mancano). */
  const durataCon = (barbiere: string) => durateScelta.get(barbiere) ?? servizio?.durataMinuti ?? 0;
  // Su Android lo si annuncia qui (un avviso che compare in una zona nuova non sempre si legge da
  // solo); su iPhone lo annuncia già `AvvisoInLinea`, e due annunci lo farebbero leggere due volte.
  useEffect(() => {
    if (avviso && Platform.OS === 'android') AccessibilityInfo.announceForAccessibility(avviso);
  }, [avviso]);

  function cambiaBarbiere(nuovo: string) {
    // Mentre la prenotazione è in corso la scelta resta ferma; toccare il barbiere già scelto
    // non cancella l'orario.
    if (prenotazione.isPending || nuovo === (barbiere ?? chiunque)) return;
    setScelta(null);
    setGiorno(null);
    setAvviso(null);
    setCalendarioConChiunque(false);
    onCambiaBarbiere(nuovo);
  }

  function scegli(s: Scelta, chiaveGiorno?: string) {
    if (prenotazione.isPending) return;
    setAvviso(null);
    if (chiaveGiorno) setGiorno(chiaveGiorno);
    // Spostando, lo stesso orario con lo stesso barbiere non è uno spostamento (il server lo
    // rifiuterebbe con `stesso_orario`): con "Chiunque" restano gli altri barbieri liberi.
    const barbieri =
      spostando && s.inizio.getTime() === spostando.inizio.getTime()
        ? s.barbieri.filter((b) => b !== spostando.barbiere.id)
        : s.barbieri;
    if (barbieri.length === 0) {
      setScelta(null);
      setAvviso(stessoOrarioTesto);
      return;
    }
    setScelta({ ...s, barbieri });
  }

  // Quello che serve per mettere subito il nuovo appuntamento nella cache (lo fa l'hook).
  const perCache = servizio
    ? { servizio, nomiBarbieri: nomi, oreLimite, durate: durateScelta }
    : undefined;

  /** L'esito si vede: la notifica che lo ripete non si mostra, e si va alla conferma. */
  function riuscito(p: Prenotato, ids: string[]) {
    ricordaEsitoMostrato(ids);
    sbloccaUscita();
    onPrenotato(p);
  }

  function conferma() {
    if (!sceltaValida || inviando.current) return;
    inviando.current = true;
    if (spostando) {
      sposta(spostando, sceltaValida);
      return;
    }
    const s = sceltaValida;
    prenotazioneNuova.mutate(
      { servizio: idServizio, inizio: s.inizio, barbieri: s.barbieri, perCache },
      {
        onSuccess: ({ id, barbiere: assegnato }) =>
          riuscito({ id, barbiere: assegnato, inizio: s.inizio }, [id]),
        // Dopo un successo il blocco resta: la schermata se ne va, e un tocco in più nel
        // frattempo non deve prenotare una seconda volta.
        onError: (e) => {
          inviando.current = false;
          rifiuta(e, s);
        },
      },
    );
  }

  function sposta(vecchio: Appuntamento, s: Scelta) {
    spostamento.mutate(
      { id: vecchio.id, inizio: s.inizio, barbieri: s.barbieri, perCache },
      {
        // La notifica "spostato" porta l'id del nuovo appuntamento.
        onSuccess: ({ id, barbiere: assegnato }) =>
          riuscito({ id, barbiere: assegnato, inizio: s.inizio }, [id, vecchio.id]),
        onError: (e) => {
          inviando.current = false;
          rifiuta(e, s);
        },
      },
    );
  }

  /**
   * Il rifiuto nel pannello. Per un altro appuntamento del cliente si tiene la richiesta (per
   * trovare quello che blocca) e si toglie la scelta: gli orari riletti non hanno più quell'orario
   * (`orari_liberi` toglie quelli che si sovrappongono agli appuntamenti del cliente) e "Conferma"
   * darebbe lo stesso rifiuto.
   */
  function rifiuta(e: unknown, s: Scelta) {
    const nuovo = erroreDiPrenotazione(e);
    vedendo.current = false;
    if (nuovo.azione === 'tuo_appuntamento') {
      // La più lunga fra i barbieri provati: l'appuntamento che blocca può toccare anche la coda.
      setRifiutata({
        codice: nuovo.codice,
        inizio: s.inizio,
        durataMinuti: Math.max(...s.barbieri.map(durataCon), 0),
      });
      setScelta(null);
    } else {
      setRifiutata(null);
    }
    setErrore(nuovo);
  }

  // Quello che blocca, cercato a ogni disegno: dopo il rifiuto gli appuntamenti si rileggono e il
  // pulsante aspetta la lettura invece di aprire l'elenco con una cache vecchia.
  const bloccante =
    rifiutata && servizio
      ? appuntamentoCheBlocca(
          miei.data ?? [],
          rifiutata.codice,
          {
            servizio: idServizio,
            inizio: rifiutata.inizio,
            fine: new Date(rifiutata.inizio.getTime() + rifiutata.durataMinuti * 60_000),
            ...(spostando ? { escludi: spostando.id } : {}),
          },
          adessoServer(),
        )
      : null;

  function vedi(id: string | null) {
    // Un tocco solo: il pannello si chiude nel disegno dopo, un secondo tocco arriverebbe prima.
    if (vedendo.current) return;
    vedendo.current = true;
    setErrore(null);
    setRifiutata(null);
    onVediAppuntamento?.(id);
  }

  const pulsanteVedi: PulsanteVedi | undefined =
    !onVediAppuntamento || !rifiutata
      ? undefined
      : bloccante
        ? { titolo: 'Vedi l’appuntamento' }
        : miei.isFetching
          ? { titolo: 'Vedi l’appuntamento', inCaricamento: true }
          : // Non si trova: da Prenota si apre l'elenco; spostando no, si perderebbe lo spostamento.
            spostando
            ? undefined
            : { titolo: 'I tuoi appuntamenti' };

  function agisci(azione: AzioneErrore) {
    // Spostando, un appuntamento che non è più quello sullo schermo (o oltre il limite) si
    // guarda nel dettaglio, che si rilegge e mostra i contatti del salone.
    // `troppe_modifiche` no: il dettaglio riproporrebbe "Sposta" senza dire perché; si resta qui.
    if (
      spostando &&
      (azione === 'ricarica' || (azione === 'contatti' && errore?.codice !== 'troppe_modifiche'))
    ) {
      setErrore(null);
      onAppuntamentoCambiato?.();
      return;
    }
    setErrore(null);
    switch (azione) {
      case 'orario_preso':
      case 'ricarica':
        // Gli orari li rilegge già la prenotazione fallita (invalidaDopoModifica).
        setScelta(null);
        return;
      case 'scegli_di_nuovo':
        void servizi.refetch();
        void barbieriServizi.refetch();
        onServizioNonValido();
        return;
      case 'accesso':
        onAccesso();
        return;
      case 'rete':
      case 'generico':
        conferma();
        return;
      default:
        return;
    }
  }

  const nomeScelto =
    sceltaValida && sceltaValida.barbieri.length === 1
      ? (nomi.get(sceltaValida.barbieri[0] ?? '') ?? '')
      : '';
  const piede =
    avviso && !sceltaValida ? (
      <View style={{ borderRadius: tema.raggio.riga, backgroundColor: tema.colori.superficie }}>
        <AvvisoInLinea tipo="informazione">{avviso}</AvvisoInLinea>
      </View>
    ) : sceltaValida && servizio && fuso ? (
      <View style={{ gap: tema.spazio.xs }}>
        {attesaLunga ? <AvvisoAttesaLunga /> : null}
        {oreLimite != null && dentroIlLimite(sceltaValida.inizio, oreLimite, adessoServer()) ? (
          <View
            style={{ borderRadius: tema.raggio.controllo, backgroundColor: tema.colori.superficie }}
          >
            <AvvisoInLinea tipo="informazione">{avvisoDentroIlLimite(oreLimite)}</AvvisoInLinea>
          </View>
        ) : null}
        <BarraRiepilogo
          titolo={giornoNumeroEOra(sceltaValida.inizio, fuso, adessoServer())}
          sottotitolo={[
            servizio.nome,
            nomeScelto || 'Chiunque',
            // Con la durata di quel barbiere, o "30–45 min" con "Chiunque" e durate diverse.
            testoDurata(sceltaValida.barbieri, durateScelta, servizio.durataMinuti),
          ].join(' · ')}
          azione={spostando ? 'Sposta' : 'Conferma'}
          onAzione={conferma}
          inCaricamento={prenotazione.isPending}
          testID="barra-riepilogo"
        />
      </View>
    ) : null;

  const giorniPrenotabili = regole.data?.giorniPrenotabili;
  const nessunPosto = giorniPrenotabili
    ? `Nessun posto libero nei prossimi ${giorniPrenotabili} giorni.`
    : 'Nessun posto libero nei giorni prenotabili.';

  // Errore a tutta pagina solo se manca un dato: una rilettura fallita lascia quelli che ci sono.
  const erroreBase =
    (servizi.isError && !servizi.data) ||
    (barbieriServizi.isError && !barbieriServizi.data) ||
    (regole.isError && !regole.data) ||
    (barbieriSalone.isError && !barbieriSalone.data);
  const nonAggiornati =
    (vistaPrimi ? primi.isRefetchError : orari.isRefetchError || primi.isRefetchError) &&
    !prenotazione.isPending;

  return (
    <SchermataPasso
      passo={2}
      titolo="Con chi, quando?"
      etichetta={spostando ? etichettaSpostamento : undefined}
      onIndietro={onIndietro}
      piede={piede}
    >
      {spostando && fuso ? (
        <AvvisoInLinea tipo="informazione">
          {`Stai spostando l’appuntamento di ${giornoEOraInFrase(spostando.inizio, fuso)} con ${conPunto(spostando.barbiere.nome)}`}
        </AvvisoInLinea>
      ) : null}
      {barbiereNonDisponibile && pronti ? (
        <AvvisoInLinea tipo="informazione">
          {spostando
            ? `${spostando.barbiere.nome} non fa più questo servizio: scegli un altro barbiere o Chiunque.`
            : 'Il barbiere di prima non è disponibile per questo servizio: scegline un altro o Chiunque.'}
        </AvvisoInLinea>
      ) : null}
      {erroreBase ? (
        <ErroreSezione
          onRiprova={() => {
            void servizi.refetch();
            void barbieriServizi.refetch();
            void regole.refetch();
            void barbieriSalone.refetch();
          }}
        />
      ) : !pronti || barbieriSalone.isPending ? (
        <PassoOrarioSkeleton />
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            // La fila arriva al bordo dello schermo: si vede che scorre.
            style={{ marginHorizontal: -tema.spazio.margineSchermata }}
            contentContainerStyle={{ paddingHorizontal: tema.spazio.margineSchermata }}
          >
            <GruppoScelte nome="Barbiere" style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
              <SceltaBarbiere
                nome="Chiunque"
                chiunque
                selezionato={barbiere === null}
                onPress={() => cambiaBarbiere(chiunque)}
              />
              {barbieri.map((b) => (
                <SceltaBarbiere
                  key={b.id}
                  nome={b.nome}
                  foto={foto.get(b.id)}
                  selezionato={barbiere === b.id}
                  onPress={() => cambiaBarbiere(b.id)}
                />
              ))}
            </GruppoScelte>
          </ScrollView>

          {nonAggiornati ? (
            <AvvisoInLinea tipo="informazione">
              Orari non aggiornati: controlla la connessione.
            </AvvisoInLinea>
          ) : null}

          {vistaPrimi ? (
            <PrimiPosti
              stato={primi}
              posti={primiOrdinati}
              fuso={fuso}
              nomi={nomi}
              foto={foto}
              scelta={sceltaValida}
              nessunPosto={nessunPosto}
              onPrendi={(o) => scegli({ inizio: o.inizio, barbieri: [o.barbiereId] })}
              onCalendario={() => {
                setScelta(null);
                setCalendarioConChiunque(true);
              }}
            />
          ) : (
            <Calendario
              barbiere={barbiere}
              nomi={nomi}
              fuso={fuso}
              primo={primoDelBarbiere}
              giorni={giorni}
              giornoAperto={giornoAperto}
              stato={orari}
              scelta={sceltaValida}
              nessunPosto={nessunPosto}
              onGiorno={(chiave) => {
                setGiorno(chiave);
                setScelta(null);
              }}
              onOrario={(o, chiave) => scegli({ inizio: o.inizio, barbieri: o.barbieri }, chiave)}
              onChiunque={() => cambiaBarbiere(chiunque)}
              onTornaAiPrimi={
                barbiere === null
                  ? () => {
                      setScelta(null);
                      setCalendarioConChiunque(false);
                    }
                  : undefined
              }
            />
          )}
        </>
      )}
      <PannelloErrore
        errore={errore}
        onAzione={agisci}
        onChiudi={() => setErrore(null)}
        {...(pulsanteVedi ? { vedi: pulsanteVedi } : {})}
        onVedi={() => {
          if (bloccante) vedi(bloccante.id);
          else if (!miei.isFetching) vedi(null);
        }}
        collegamenti={salone.data ? collegamentiContatti(salone.data.contatti, Platform.OS) : null}
      />
    </SchermataPasso>
  );
}

// --- "Chiunque": i primi posti liberi di tutti -------------------------------------------------

function PrimiPosti({
  stato,
  posti,
  fuso,
  nomi,
  foto,
  scelta,
  nessunPosto,
  onPrendi,
  onCalendario,
}: {
  stato: ReturnType<typeof usePrimiPostiLiberi>;
  posti: { inizio: Date; barbiereId: string }[];
  fuso: string | undefined;
  nomi: Map<string, string>;
  foto: Map<string, string | null>;
  scelta: Scelta | null;
  nessunPosto: string;
  onPrendi: (o: { inizio: Date; barbiereId: string }) => void;
  onCalendario: () => void;
}) {
  if (stato.isError && !stato.data) {
    return <ErroreSezione onRiprova={() => void stato.refetch()} />;
  }
  return (
    <View style={{ gap: tema.spazio.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xs }}>
        <Icona nome="primoPosto" colore="oro" decorativa />
        <Etichetta colore="oro">I primi posti liberi</Etichetta>
      </View>
      {stato.isPending || !fuso ? (
        <GruppoSkeleton etichetta="Caricamento dei posti liberi">
          {[0, 1, 2].map((i) => (
            <RigaPostoLiberoSkeleton key={i} />
          ))}
        </GruppoSkeleton>
      ) : posti.length === 0 ? (
        <TestoVivo colore="testoSecondario">
          {`${nessunPosto} Chiama o scrivi al salone: a volte si libera un posto.`}
        </TestoVivo>
      ) : (
        <View>
          {posti.map((o, i) => {
            const preso =
              scelta?.inizio.getTime() === o.inizio.getTime() &&
              scelta.barbieri[0] === o.barbiereId;
            return (
              <RigaPostoLibero
                key={`${o.barbiereId}|${o.inizio.getTime()}`}
                quando={quandoPostoLibero(o.inizio, fuso, adessoServer())}
                barbiere={nomi.get(o.barbiereId) ?? ''}
                foto={foto.get(o.barbiereId)}
                // In oro il posto scelto; senza scelta, il primo.
                principale={scelta ? preso : i === 0}
                onPrendilo={() => onPrendi(o)}
                separatore={i < posti.length - 1}
              />
            );
          })}
        </View>
      )}
      <Pulsante
        titolo="Scegli tu giorno e ora"
        variante="secondario"
        icona="data"
        onPress={onCalendario}
      />
    </View>
  );
}

// --- Un barbiere (o "Chiunque" sul calendario): giorni e orari ---------------------------------

function Calendario({
  barbiere,
  nomi,
  fuso,
  primo,
  giorni,
  giornoAperto,
  stato,
  scelta,
  nessunPosto,
  onGiorno,
  onOrario,
  onChiunque,
  onTornaAiPrimi,
}: {
  barbiere: string | null;
  nomi: Map<string, string>;
  fuso: string | undefined;
  primo: { inizio: Date; barbiereId: string } | undefined;
  giorni: GiornoLibero[];
  giornoAperto: GiornoLibero | null;
  stato: ReturnType<typeof useOrariLiberi>;
  scelta: Scelta | null;
  nessunPosto: string;
  onGiorno: (chiave: string) => void;
  onOrario: (o: OrarioDelGiorno, chiaveGiorno: string) => void;
  onChiunque: () => void;
  onTornaAiPrimi?: () => void;
}) {
  if (stato.isError && giorni.length === 0) {
    return <ErroreSezione onRiprova={() => void stato.refetch()} />;
  }
  const caricamento = stato.isPending || !fuso;
  if (!caricamento && giorni.length === 0 && !stato.hasNextPage) {
    return (
      <View style={{ gap: tema.spazio.s, alignItems: 'flex-start' }}>
        <TestoVivo colore="testoSecondario">
          {barbiere
            ? `${nessunPosto} Prova con un altro barbiere o con Chiunque.`
            : `${nessunPosto} Chiama o scrivi al salone: a volte si libera un posto.`}
        </TestoVivo>
        {barbiere ? <Pillola titolo="Prova con Chiunque" onPress={onChiunque} /> : null}
      </View>
    );
  }

  return (
    <View style={{ gap: tema.spazio.traGruppi }}>
      {barbiere ? (
        caricamento ? (
          <Skeleton altezza={tema.misura.pulsantePrincipale + tema.spazio.xl} raggio="riga" />
        ) : primo && fuso ? (
          <PrimoPosto
            barbiere={nomi.get(primo.barbiereId) ?? ''}
            quando={quandoInFrase(primo.inizio, fuso, adessoServer())}
            onPrendilo={() =>
              onOrario(
                {
                  inizio: primo.inizio,
                  barbieri: [primo.barbiereId],
                  ...partiOra(primo.inizio, fuso),
                },
                dataLocale(primo.inizio, fuso),
              )
            }
          />
        ) : null
      ) : onTornaAiPrimi ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Pillola titolo="Torna ai primi posti liberi" onPress={onTornaAiPrimi} />
        </View>
      ) : null}

      {caricamento ? (
        <GruppoSkeleton etichetta="Caricamento degli orari" style={{ gap: tema.spazio.m }}>
          <GiorniSkeleton />
          <OrariSkeleton righe={2} />
        </GruppoSkeleton>
      ) : (
        <>
          <StrisciaGiorni giorni={giorni} aperto={giornoAperto} stato={stato} onGiorno={onGiorno} />
          {giornoAperto ? (
            <OrariDelGiorno
              giorno={giornoAperto}
              scelta={scelta}
              onOrario={(o) => onOrario(o, giornoAperto.chiave)}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function partiOra(inizio: Date, fuso: string) {
  const p = partiNelFuso(inizio, fuso);
  return { ore: p.ore, minuti: p.minuti };
}

function StrisciaGiorni({
  giorni,
  aperto,
  stato,
  onGiorno,
}: {
  giorni: GiornoLibero[];
  aperto: GiornoLibero | null;
  stato: ReturnType<typeof useOrariLiberi>;
  onGiorno: (chiave: string) => void;
}) {
  const altri = () => {
    if (stato.hasNextPage && !stato.isFetchingNextPage) void stato.fetchNextPage();
  };
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = stato;
  // Il primo blocco può non avere giorni (salone chiuso due settimane): si legge il successivo.
  useEffect(() => {
    if (giorni.length === 0 && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [giorni.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Il giorno aperto resta in vista, anche quando lo sceglie "Prendilo".
  const lista = useRef<FlatList<GiornoLibero>>(null);
  const indiceAperto = aperto ? giorni.findIndex((g) => g.chiave === aperto.chiave) : -1;
  useEffect(() => {
    if (indiceAperto < 0) return;
    lista.current?.scrollToIndex({ index: indiceAperto, viewPosition: 0.5, animated: true });
  }, [indiceAperto]);

  return (
    <View style={{ gap: tema.spazio.s }}>
      {aperto ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: tema.spazio.s,
            flexWrap: 'wrap',
          }}
        >
          <Etichetta>{nomeMese(aperto.parti.mese)}</Etichetta>
          <Testo stile="secondario">{postiDelGiorno(aperto.parti, aperto.totale)}</Testo>
        </View>
      ) : null}
      <GruppoScelte nome="Giorno">
        <FlatList
          ref={lista}
          horizontal
          data={giorni}
          // Un giorno non ancora disegnato: si scorre fin dove si può, poi ci si riprova.
          onScrollToIndexFailed={({ highestMeasuredFrameIndex }) =>
            lista.current?.scrollToIndex({ index: highestMeasuredFrameIndex, animated: true })
          }
          keyExtractor={(g) => g.chiave}
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -tema.spazio.margineSchermata }}
          contentContainerStyle={{
            paddingHorizontal: tema.spazio.margineSchermata,
            gap: tema.spazio.xs,
          }}
          onEndReached={altri}
          onEndReachedThreshold={0.5}
          renderItem={({ item }) => (
            <TesseraGiorno
              sigla={siglaGiorno(item.parti.giornoSettimana)}
              numero={item.parti.giorno}
              selezionato={item.chiave === aperto?.chiave}
              onPress={() => onGiorno(item.chiave)}
              etichetta={etichettaGiorno(item.parti, item.totale)}
            />
          )}
          ListFooterComponent={
            stato.isFetchingNextPage ? (
              <View style={{ marginLeft: tema.spazio.xs }}>
                <GiorniSkeleton quanti={2} />
              </View>
            ) : undefined
          }
        />
      </GruppoScelte>
      {stato.isFetchNextPageError ? (
        <AvvisoInLinea tipo="informazione">
          Gli altri giorni non si caricano: scorri di nuovo tra poco.
        </AvvisoInLinea>
      ) : null}
    </View>
  );
}

function OrariDelGiorno({
  giorno,
  scelta,
  onOrario,
}: {
  giorno: GiornoLibero;
  scelta: Scelta | null;
  onOrario: (o: OrarioDelGiorno) => void;
}) {
  return (
    <View style={{ gap: tema.spazio.m }}>
      {giorno.mattina.length > 0 ? (
        <GrigliaOrari
          nome="Mattina"
          orari={giorno.mattina}
          giorno={giorno}
          scelta={scelta}
          onOrario={onOrario}
        />
      ) : null}
      {giorno.pomeriggio.length > 0 ? (
        <GrigliaOrari
          nome="Pomeriggio"
          orari={giorno.pomeriggio}
          giorno={giorno}
          scelta={scelta}
          onOrario={onOrario}
        />
      ) : null}
    </View>
  );
}

function GrigliaOrari({
  nome,
  orari,
  giorno,
  scelta,
  onOrario,
}: {
  nome: string;
  orari: OrarioDelGiorno[];
  giorno: GiornoLibero;
  scelta: Scelta | null;
  onOrario: (o: OrarioDelGiorno) => void;
}) {
  const gap = tema.spazio.s;
  const perRiga = useInColonna() ? orariPerRigaTestoGrande : orariPerRiga;
  // Righe esplicite con tessere `flex: 1`, non una larghezza calcolata: con la larghezza divisa
  // in parti esatte (125,33 punti) gli arrotondamenti del telefono mandavano a capo la terza
  // tessera, e su iPhone grandi gli orari stavano su due colonne (report di prova 0.2.0, P16).
  // L'ultima riga si completa con spazi vuoti, così le tessere restano tutte uguali.
  const righe: OrarioDelGiorno[][] = [];
  for (let i = 0; i < orari.length; i += perRiga) righe.push(orari.slice(i, i + perRiga));
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Testo stile="secondario">{nome}</Testo>
      <GruppoScelte nome={`Orari: ${nome.toLowerCase()}`}>
        <View style={{ width: '100%', gap }}>
          {righe.map((riga) => (
            <View key={riga[0]?.inizio.getTime()} style={{ flexDirection: 'row', gap }}>
              {riga.map((o) => (
                <TesseraOrario
                  key={o.inizio.getTime()}
                  ora={formattaOra(o.ore, o.minuti)}
                  selezionato={scelta?.inizio.getTime() === o.inizio.getTime()}
                  onPress={() => onOrario(o)}
                  etichetta={etichettaOrario({ ...giorno.parti, ore: o.ore, minuti: o.minuti })}
                  style={{ flex: 1 }}
                />
              ))}
              {Array.from({ length: perRiga - riga.length }, (_, i) => (
                <PostoVuoto key={`vuoto-${i}`} />
              ))}
            </View>
          ))}
        </View>
      </GruppoScelte>
    </View>
  );
}

function PassoOrarioSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento" style={{ gap: tema.spazio.traGruppi }}>
      <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
        {[0, 1, 2, 3].map((i) => (
          <SceltaBarbiereSkeleton key={i} />
        ))}
      </View>
      <Skeleton altezza={tema.misura.pulsantePrincipale + tema.spazio.xl} raggio="riga" />
      <GiorniSkeleton />
      <OrariSkeleton righe={2} />
    </GruppoSkeleton>
  );
}

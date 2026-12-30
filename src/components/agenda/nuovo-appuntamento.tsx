// Nuovo appuntamento del gestionale (schermate 27 e 46): "Chi viene?", poi servizio, barbiere,
// giorno e ora, ognuno in un pannello; "Salva appuntamento" chiama `salone_nuovo_appuntamento`.
// Dal tocco su uno spazio libero dell'agenda arrivano già barbiere e ora (`?barbiere&inizio`).
// Le risposte del server che chiedono qualcosa (fuori orario, telefono già noto) aprono un
// pannello di conferma e riprovano con la risposta; le altre restano scritte sopra il pulsante.
// Il salvataggio non parte due volte (doppio tocco) e mentre è in corso non si esce.
// "Si ripete" (schermata 28) trasforma l'appuntamento in un fisso: cadenza, fine, l'anteprima delle
// date dal server e "Salva 28 appuntamenti" con `crea_serie`, che crea solo le date libere.
import { router, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Card } from '@/components/card';
import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { RigaScelta, RigaSceltaSkeleton } from '@/components/riga-scelta';
import { GruppoSkeleton } from '@/components/skeleton';
import { Testata } from '@/components/testata';
import { Testo } from '@/components/testo';
import {
  chiLoFa,
  chiPerIlServer,
  cosaManca,
  finoEffettivo,
  giornoSettimanaDi,
  quantiDaCreare,
  testoCadenza,
  cadenze,
  giornoDelCambio,
  inizioDelCambio,
  inizioRinnovo,
  primoGiornoDelCambio,
  testoDatePrese,
  testoGiornoLungo,
  titoloSalvaSerie,
  useAnteprimaSerie,
  useCambiaSerie,
  useCreaSerie,
  type Cadenza,
  type ModoFisso,
  type RichiestaSerie,
  erroreDelSalone,
  giaRegistrati,
  giornoNelSalone,
  testoQuando,
  testoServizio,
  nomeCliente as nomeDelCliente,
  useModificaAppuntamentoSalone,
  useNuovoAppuntamentoSalone,
  useServiziDelSalone,
  useSoloLettura,
  type DettaglioAppuntamento,
  type ErroreSalone,
  type ChiViene as ChiVieneServer,
  type GiaRegistrato,
  type SceltaChi,
} from '@/lib/gestionale';
import { useAdessoDelGiorno } from '@/lib/gestionale/adesso';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { nomeIntero } from '@/lib/nome-intero';
import { adessoServer } from '@/lib/orologio';
import { useSalone } from '@/lib/salone';
import { formattaOra, partiNelFuso } from '@/lib/salone/fuso';
import { tema, useLarghezza } from '@/theme';
import { useFinestraBassa } from '@/theme/scala-sito';

import { ChiViene } from './chi-viene';
import { RigheBarbiere, SceltaQuando, SceltaServizio } from './scelte-nuovo';
import { ProssimeDate, SceltaCadenza, SceltaFino } from './si-ripete';

export type PropsNuovoAppuntamento = {
  /** Dal tocco su uno spazio libero, o il barbiere di chi è collegato. */
  barbiereIniziale: string | null;
  inizioIniziale: Date | null;
  /**
   * Lo spostamento (dal "Sposta" del dettaglio): lo stesso selettore, con il cliente fisso, la riga
   * "Stai spostando", servizio, barbiere e ora di partenza dell'appuntamento, il suo orario contato
   * come libero (`ignora`) e `salone_modifica_appuntamento` con la versione letta.
   */
  spostando?: DettaglioAppuntamento;
  /** Dalla scheda di un cliente ("Prenota per Marco"): già scelto, e dopo si torna alla scheda. */
  cliente?: Exclude<SceltaChi, { tipo: 'nuovo' }>;
  /**
   * L'appuntamento fisso di `d` (dal dettaglio): "Questo e i successivi" (`cambia`, con
   * `cambia_serie` e le date vecchie contate come libere) o il rinnovo (`rinnova`, una serie nuova
   * dopo l'ultima data). Cliente fisso, cadenza senza "Mai".
   */
  fisso?: { modo: ModoFisso; d: DettaglioAppuntamento };
};

/**
 * Da dove parte il modulo di un fisso: i valori della serie (barbiere, servizio, ora), non quelli
 * di una data spostata con "Solo questo"; per il cambio il giorno di questo appuntamento, per il
 * rinnovo la prima data della serie dopo la sua fine.
 */
function partenzaFisso(
  fisso: NonNullable<PropsNuovoAppuntamento['fisso']>,
  fuso: string | null,
): {
  inizio: Date | null;
  ripete: Cadenza | null;
  fino: string | null;
  servizioId: string;
  barbiereId: string;
} {
  const { d } = fisso;
  const s = d.serie;
  const ripete =
    s && cadenze.includes(s.ogniSettimane as Cadenza) ? (s.ogniSettimane as Cadenza) : 1;
  const valori = {
    servizioId: s?.servizioId ?? d.servizioId,
    barbiereId: s?.barbiereId ?? d.barbiereId,
  };
  // Letta una volta (inizializzazione dello stato), non a ogni disegno.
  const adesso = adessoServer();
  if (fisso.modo === 'cambia') {
    return {
      inizio: fuso ? inizioDelCambio(d, adesso, fuso) : d.inizio,
      ripete,
      fino: s?.finoAl ?? null,
      ...valori,
    };
  }
  return {
    inizio: s && fuso ? inizioRinnovo(s, adesso, fuso) : null,
    ripete,
    fino: null,
    ...valori,
  };
}

/** Il cliente della serie come scelta di "Chi viene?". */
function chiDelFisso(d: DettaglioAppuntamento): SceltaChi | null {
  const c = d.cliente;
  return c.tipo === 'anonimo'
    ? null
    : { tipo: c.tipo, id: c.id, nome: nomeDelCliente(c), riga: '' };
}

type Pannello =
  | { tipo: 'servizio' | 'barbiere' | 'quando' | 'ripete' | 'fino' }
  | { tipo: 'fuori_orario'; titolo: string }
  /** L'appuntamento fisso con date fuori orario: tutte o solo quelle in orario. */
  | { tipo: 'fuori_orario_serie'; fuori: number; libere: number }
  | { tipo: 'telefono'; gia: GiaRegistrato[] };

type Opzioni = { fuoriOrarioOk?: boolean; creaComunque?: boolean; chi?: SceltaChi };

/** Dove torna l'agenda dopo il salvataggio. */
type Ritorno = { giorno: string | null; barbiere: string };

export function NuovoAppuntamento({
  barbiereIniziale,
  inizioIniziale,
  spostando,
  cliente,
  fisso,
}: PropsNuovoAppuntamento) {
  const salone = useSalone();
  const fuso = salone.data?.fuso ?? null;
  const [partenza] = useState(() => (fisso ? partenzaFisso(fisso, fuso) : null));
  const cambiando = fisso?.modo === 'cambia' ? fisso.d : null;
  const catalogo = useServiziDelSalone();
  const soloLettura = useSoloLettura();
  const nuovoAppuntamento = useNuovoAppuntamentoSalone();
  const modifica = useModificaAppuntamentoSalone();
  const nuovaSerie = useCreaSerie();
  const cambioSerie = useCambiaSerie();
  // "Si ripete": null è "Mai". Spostando non c'è (si sposta solo quella data).
  const [ripete, setRipete] = useState<Cadenza | null>(partenza?.ripete ?? null);
  const [finoScelto, setFinoScelto] = useState<string | null>(partenza?.fino ?? null);
  const serie = !spostando && ripete !== null;
  const salvataggio = spostando
    ? modifica
    : cambiando
      ? cambioSerie
      : serie
        ? nuovaSerie
        : nuovoAppuntamento;
  const sbloccaUscita = usePreventRemove(salvataggio.isPending);
  // Il pulsante sta sopra il menu del gestionale, che galleggia in basso.
  const spazioSotto = useSpazioSottoIlMenu();
  const compatta = useLarghezza() === 'compatta';
  // Telefono girato: il titolo, che ripete il nome del campo, lascia il posto al primo cliente.
  const bassa = useFinestraBassa(spazioSotto ?? 0, altezzaPrimoCliente);

  const [chi, setChi] = useState<SceltaChi | null>(() =>
    fisso ? chiDelFisso(fisso.d) : (cliente ?? null),
  );
  const [cercando, setCercando] = useState(false);
  const [servizioId, setServizioId] = useState<string | null>(
    partenza?.servizioId ?? spostando?.servizioId ?? null,
  );
  const [barbiereId, setBarbiereId] = useState<string | null>(
    partenza?.barbiereId ?? spostando?.barbiereId ?? barbiereIniziale,
  );
  const [inizio, setInizio] = useState<Date | null>(
    partenza ? partenza.inizio : (spostando?.inizio ?? inizioIniziale),
  );
  const [giorno, setGiorno] = useState<string | null>(null);
  const [pannello, setPannello] = useState<Pannello | null>(null);
  const pannelloScelte =
    pannello?.tipo === 'servizio' ||
    pannello?.tipo === 'barbiere' ||
    pannello?.tipo === 'quando' ||
    pannello?.tipo === 'ripete' ||
    pannello?.tipo === 'fino';
  // Mentre scende il pannello tiene il suo contenuto: svuotarlo subito lo farebbe accorciare.
  const [sceltaAperta, setSceltaAperta] = useState<Pannello | null>(null);
  if (pannelloScelte && pannello !== sceltaAperta) setSceltaAperta(pannello);
  const [avviso, setAvviso] = useState<
    | (Pick<ErroreSalone, 'titolo' | 'testo'> & {
        vedi?: string | null;
        /** Il fisso non si può più salvare da qui (sparito, fermato, rinnovato da un altro). */
        tornaAgenda?: boolean;
      })
    | null
  >(null);
  // Il fisso salvato con meno date di quelle promesse: si dice prima di tornare all'agenda. Da qui
  // il modulo non salva più (un secondo tocco creerebbe un'altra serie).
  const [salvato, setSalvato] = useState<(Ritorno & { testo: string }) | null>(null);
  const [mostraErrori, setMostraErrori] = useState(false);
  const inviando = useRef(false);
  // Spostando: l'appuntamento come lo conosce chi sposta, con la sua versione. Il dettaglio si
  // rilegge da solo (tempo reale, ogni minuto, al ritorno sull'app), ma la versione da mandare non
  // lo segue: se un altro lo cambia, il server risponde `appuntamento_cambiato` invece di
  // sovrascrivere in silenzio la sua modifica. Solo dopo quel rifiuto si passa alla lettura nuova.
  const [base, setBase] = useState(spostando);
  const [allineaAllaRilettura, setAllineaAllaRilettura] = useState(false);
  if (allineaAllaRilettura && spostando && base && spostando.versione !== base.versione) {
    // Arrivata la rilettura dopo il rifiuto (aggiornamento durante il render, senza effetto): quello
    // che chi sposta non ha toccato segue l'appuntamento di adesso; le sue scelte restano.
    if (servizioId === base.servizioId) setServizioId(spostando.servizioId);
    if (barbiereId === base.barbiereId) setBarbiereId(spostando.barbiereId);
    if (inizio?.getTime() === base.inizio.getTime()) setInizio(spostando.inizio);
    setBase(spostando);
    setAllineaAllaRilettura(false);
  }
  // Le risposte già date (fuori orario sì, è un'altra persona) valgono anche per il tentativo
  // dopo: confermato il fuori orario, "No, è un'altra persona" non lo richiede. Si azzerano
  // appena cambia una scelta.
  const confermate = useRef<Opzioni>({});
  useEffect(() => {
    confermate.current = {};
  }, [chi, servizioId, barbiereId, inizio, ripete, finoScelto]);

  const servizi = useMemo(
    () =>
      (catalogo.data?.servizi ?? []).filter(
        (s) => s.attivo && chiLoFa(s, catalogo.data?.barbieri ?? []).length > 0,
      ),
    [catalogo.data],
  );
  const servizio = servizi.find((s) => s.id === servizioId) ?? null;
  const chiFa = useMemo(
    () =>
      servizio
        ? chiLoFa(servizio, catalogo.data?.barbieri ?? [])
        : (catalogo.data?.barbieri ?? [])
            .filter((b) => b.attivo)
            .map((barbiere) => ({ barbiere, durataMinuti: null })),
    [servizio, catalogo.data],
  );
  const barbiere = chiFa.find((c) => c.barbiere.id === barbiereId) ?? null;
  // La serie: il primo giorno è quello dell'appuntamento scelto, la fine quella scelta se vale
  // ancora per quel giorno, altrimenti sei mesi dopo.
  const primoGiorno = fuso && inizio ? giornoNelSalone(inizio, fuso) : null;
  const fino = primoGiorno ? finoEffettivo(finoScelto, primoGiorno) : null;
  const giornoSettimana = primoGiorno ? giornoSettimanaDi(primoGiorno) : null;
  const richiestaSerie: RichiestaSerie | null =
    serie && servizio && barbiere && inizio && fino
      ? {
          servizioId: servizio.id,
          barbiereId: barbiere.barbiere.id,
          inizio,
          ogniSettimane: ripete,
          finoAl: fino,
        }
      : null;
  // Per un nome nuovo nessun cliente: non ha ancora appuntamenti suoi che occupano una data.
  const chiAnteprima = chi && chi.tipo !== 'nuovo' ? chiPerIlServer(chi) : null;
  // "Questo e i successivi": le date della serie vecchia contano come libere (le annulla il cambio).
  const anteprima = useAnteprimaSerie(chiAnteprima, richiestaSerie, cambiando?.serie?.id ?? null);
  // Oggi nel salone, che cambia da solo a mezzanotte: non si legge l'ora durante il disegno (il
  // React Compiler terrebbe il primo valore). `adesso` si rilegge solo quando cambia il giorno.
  const { oggi, adesso } = useAdessoDelGiorno(fuso ?? undefined, true);
  const annoAdesso = oggi ? Number(oggi.slice(0, 4)) : 0;
  // Il giorno del calendario: quello scelto, poi quello dell'ora già scelta, poi oggi.
  const giornoMostrato = giorno ?? (fuso && inizio ? giornoNelSalone(inizio, fuso) : null) ?? oggi;

  function dopoIlSalvataggio(r: Ritorno) {
    if (cliente) {
      tornaIndietro({ pathname: '/clienti/[id]', params: { id: cliente.id } });
      return;
    }
    router.dismissTo({
      pathname: '/agenda',
      params: { ...(r.giorno ? { giorno: r.giorno } : {}), barbiere: r.barbiere },
    });
  }

  function scegliServizio(id: string) {
    setServizioId(id);
    const nuovo = servizi.find((s) => s.id === id);
    // Il barbiere che non fa il servizio nuovo si toglie; l'ora resta (il server la ricontrolla).
    if (
      nuovo &&
      barbiereId &&
      !chiLoFa(nuovo, catalogo.data?.barbieri ?? []).some((c) => c.barbiere.id === barbiereId)
    ) {
      setBarbiereId(null);
    }
    setAvviso(null);
    setPannello(null);
  }

  /**
   * L'appuntamento fisso: aspetta l'anteprima, chiede delle date fuori orario (tutte o solo quelle
   * in orario) e crea la serie. Il server rifà il calcolo: se nel frattempo una data è stata
   * presa, la salta (`creati` lo dice), e se non ne resta nessuna risponde `nessuna_data`.
   */
  async function salvaSerie(chiServer: ChiVieneServer, opzioni: Opzioni) {
    if (salvato) return;
    const a = anteprima.data;
    if (!richiestaSerie || !barbiere || !a || anteprima.isPlaceholderData) {
      setAvviso({ titolo: 'Un attimo', testo: 'Stiamo controllando quali date sono libere.' });
      return;
    }
    if (a.fuoriOrario > 0 && opzioni.fuoriOrarioOk === undefined) {
      setPannello({ tipo: 'fuori_orario_serie', fuori: a.fuoriOrario, libere: a.libere });
      return;
    }
    if (quantiDaCreare(a, opzioni.fuoriOrarioOk === true) === 0) {
      setPannello(null);
      setAvviso({
        titolo: 'Nessuna data è libera',
        testo: 'Cambia ora, barbiere o fino a quando.',
      });
      return;
    }
    const daData = cambiando && fuso ? giornoDelCambio(cambiando.inizio, fuso) : null;
    const serieId = cambiando?.serie?.id ?? null;
    if (cambiando && (!daData || !serieId)) {
      setAvviso({
        titolo: 'Non riusciamo a cambiarlo',
        testo: 'Torna all’agenda e riapri l’appuntamento.',
        tornaAgenda: true,
      });
      return;
    }
    // "Questo e i successivi" non torna fino alla data precedente: quella resta, e il server
    // annullerebbe dal primo giorno nuovo (prima_della_precedente). Lo si dice prima di salvare.
    const primoPermesso =
      cambiando?.serie && fuso ? primoGiornoDelCambio(cambiando.serie, fuso) : null;
    if (
      primoPermesso &&
      primoGiorno &&
      primoGiorno < primoPermesso &&
      cambiando?.serie?.precedente
    ) {
      setPannello(null);
      setAvviso({
        titolo: 'Scegli un giorno più avanti',
        testo: `${testoGiornoLungo(giornoNelSalone(cambiando.serie.precedente, fuso as string) ?? primoPermesso, annoAdesso)} c’è già un appuntamento fisso: la prima data nuova viene dopo.`,
      });
      return;
    }
    const promessi = quantiDaCreare(a, opzioni.fuoriOrarioOk === true);
    const rinnova = fisso?.modo === 'rinnova' ? (fisso.d.serie?.id ?? null) : null;
    inviando.current = true;
    setAvviso(null);
    try {
      const esito =
        cambiando && daData && serieId
          ? await cambioSerie.mutateAsync({
              ...richiestaSerie,
              serieId,
              daData,
              appuntamentoId: cambiando.id,
              fuoriOrarioOk: opzioni.fuoriOrarioOk,
            })
          : await nuovaSerie.mutateAsync({
              ...richiestaSerie,
              chi: chiServer,
              fuoriOrarioOk: opzioni.fuoriOrarioOk,
              ...(rinnova ? { rinnova } : {}),
            });
      sbloccaUscita();
      // L'agenda del giorno del primo appuntamento creato (la prima data scelta può essere stata
      // presa nel frattempo), sulla colonna del barbiere.
      const ritorno: Ritorno = {
        giorno:
          (esito.primoInizio && giornoNelSalone(esito.primoInizio, fuso as string)) || primoGiorno,
        barbiere: barbiere.barbiere.id,
      };
      const prese = testoDatePrese(esito.creati, promessi);
      AccessibilityInfo.announceForAccessibility(
        prese ??
          (esito.creati === 1
            ? 'Salvato 1 appuntamento fisso'
            : `Salvati ${esito.creati} appuntamenti fissi`),
      );
      if (prese) {
        // Nel frattempo qualcuno ha preso delle date: lo si dice, poi si torna all'agenda.
        setSalvato({ ...ritorno, testo: prese });
        setPannello(null);
        return;
      }
      setPannello(null);
      dopoIlSalvataggio(ritorno);
    } catch (errore) {
      const nome = chi?.tipo === 'nuovo' ? chi.campi.nome.trim() : (chi?.nome ?? null);
      const e = messaggioDopoErrore(
        erroreDelSalone(errore, { barbiere: barbiere.barbiere.nome, cliente: nome }),
        false,
      );
      if (e.azione === 'telefono_esistente') {
        const gia = giaRegistrati(errore);
        if (gia.length > 0) {
          setPannello({ tipo: 'telefono', gia });
          return;
        }
      }
      setPannello(null);
      if (e.azione === 'scegli_orario') setInizio(null);
      if (e.azione === 'scegli_di_nuovo') {
        setServizioId(null);
        setBarbiereId(null);
      }
      if (fisso) {
        // Cambio e rinnovo non hanno "Chi viene?": se il cliente o il fisso non ci sono più, o il
        // fisso è stato fermato, cambiato o rinnovato da un altro, da qui non si salva: si torna
        // all'agenda (prima il cliente si azzerava e il modulo restava bloccato).
        if (e.codice === 'non_trovato') {
          setAvviso({
            titolo: 'Questo appuntamento fisso non c’è più',
            testo: 'Nel frattempo il cliente o il fisso sono stati eliminati.',
            tornaAgenda: true,
          });
          return;
        }
        setAvviso({ ...e, tornaAgenda: e.azione === 'ricarica' });
        return;
      }
      if (e.codice === 'non_trovato') setChi(null);
      setAvviso(e);
    } finally {
      inviando.current = false;
    }
  }

  async function salva(nuove: Opzioni = {}) {
    if (inviando.current) return;
    const { chi: _chi, ...daRicordare } = nuove;
    confermate.current = { ...confermate.current, ...daRicordare };
    const opzioni: Opzioni = { ...confermate.current, chi: nuove.chi };
    const scelta = opzioni.chi ?? chi;
    setMostraErrori(true);
    const manca = cosaManca({
      // Spostando, il cliente non si cambia: conta come scelto.
      chi: base ? { tipo: 'app', id: base.id, nome: '', riga: '' } : scelta,
      servizioId: servizio?.id ?? null,
      barbiereId: barbiere?.barbiere.id ?? null,
      inizio,
    });
    const chiServer = base ? null : chiPerIlServer(scelta, opzioni.creaComunque);
    if (manca || (!base && !chiServer) || !servizio || !barbiere || !inizio) {
      setAvviso({ titolo: manca ?? 'Controlla i dati del cliente', testo: '' });
      return;
    }
    if (serie && chiServer) {
      await salvaSerie(chiServer, opzioni);
      return;
    }
    inviando.current = true;
    setAvviso(null);
    try {
      const giornoFatto = fuso ? giornoNelSalone(inizio, fuso) : null;
      if (base) {
        await modifica.mutateAsync({
          id: base.id,
          // La versione da cui è partito chi sposta (vedi `base`), mai quella riletta da sola.
          versione: base.versione,
          servizioId: servizio.id,
          barbiereId: barbiere.barbiere.id,
          inizio,
          fuoriOrarioOk: opzioni.fuoriOrarioOk,
        });
      } else if (chiServer) {
        await nuovoAppuntamento.mutateAsync({
          chi: chiServer,
          servizioId: servizio.id,
          barbiereId: barbiere.barbiere.id,
          inizio,
          fuoriOrarioOk: opzioni.fuoriOrarioOk,
        });
      }
      setPannello(null);
      sbloccaUscita();
      // L'agenda del giorno dell'appuntamento, sulla colonna del barbiere: il blocco nuovo è lì.
      dopoIlSalvataggio({ giorno: giornoFatto, barbiere: barbiere.barbiere.id });
    } catch (errore) {
      const nomeCliente = base
        ? nomeDelCliente(base.cliente)
        : scelta?.tipo === 'nuovo'
          ? scelta.campi.nome.trim()
          : (scelta?.nome ?? null);
      const e = messaggioDopoErrore(
        erroreDelSalone(errore, { barbiere: barbiere.barbiere.nome, cliente: nomeCliente }),
        Boolean(base),
      );
      if (e.codice === 'appuntamento_cambiato') {
        // Il dettaglio si sta già rileggendo (onSettled): appena arriva, la versione nuova.
        setAllineaAllaRilettura(true);
      }
      if (e.azione === 'conferma_fuori_orario') {
        setPannello({ tipo: 'fuori_orario', titolo: e.titolo });
        return;
      }
      if (e.azione === 'telefono_esistente') {
        const gia = giaRegistrati(errore);
        if (gia.length > 0) {
          setPannello({ tipo: 'telefono', gia });
          return;
        }
      }
      setPannello(null);
      if (e.azione === 'scegli_orario') setInizio(null);
      if (e.azione === 'cliente_occupato') {
        // Il server non dice quale: "Vedi" apre l'elenco di quel giorno, dove c'è.
        setAvviso({ ...e, vedi: fuso ? giornoNelSalone(inizio, fuso) : null });
        return;
      }
      if (e.azione === 'scegli_di_nuovo') {
        setServizioId(null);
        setBarbiereId(null);
      }
      // Nel nuovo appuntamento `non_trovato` è il cliente (account eliminato, scheda tolta dalla
      // pulizia): si sceglie di nuovo chi viene, invece di riprovare all'infinito.
      if (!base && e.codice === 'non_trovato') setChi(null);
      setAvviso(e);
    } finally {
      inviando.current = false;
    }
  }

  if ((catalogo.isError && !catalogo.data) || (salone.isError && !fuso)) {
    return (
      <SchermataModulo conTestata spazioInFondo={spazioSotto}>
        <IntestazioneAppuntamento spostando={Boolean(spostando)} fisso={fisso?.modo} />
        <ErroreSezione
          onRiprova={() => {
            void catalogo.refetch();
            void salone.refetch();
          }}
          testID="nuovo-errore"
        />
      </SchermataModulo>
    );
  }

  const pronto = catalogo.data && fuso;
  const senzaApp = !spostando && !fisso && chi !== null && chi.tipo !== 'app';
  // Il pulsante della serie dice quanti appuntamenti nascono, a date lette (mai le vecchie).
  const anteprimaPronta = serie && anteprima.data && !anteprima.isPlaceholderData;
  const daCreare = anteprimaPronta && anteprima.data ? quantiDaCreare(anteprima.data, true) : null;
  // Sul telefono, girato o con la tastiera aperta, sotto il campo resta posto per poche righe: mentre si cerca
  // vanno ai clienti trovati, e il pulsante torna appena se ne sceglie uno.
  const lasciaPosto = (compatta || bassa) && cercando && !soloLettura;
  const titoloSalva = spostando
    ? 'Sposta l’appuntamento'
    : cambiando && daCreare !== null
      ? daCreare === 1
        ? 'Cambia: 1 appuntamento'
        : `Cambia: ${daCreare} appuntamenti`
      : serie
        ? daCreare !== null
          ? titoloSalvaSerie(daCreare)
          : 'Salva appuntamenti'
        : 'Salva appuntamento';

  return (
    <SchermataModulo
      conTestata
      spazioInFondo={spazioSotto}
      piede={
        lasciaPosto ? undefined : (
          <View style={{ gap: tema.spazio.s }}>
            {avviso ? (
              <View style={{ gap: tema.spazio.xs }}>
                <AvvisoInLinea>
                  {avviso.testo ? `${avviso.titolo}. ${avviso.testo}` : `${avviso.titolo}.`}
                </AvvisoInLinea>
                {avviso.tornaAgenda ? (
                  <AzioneTesto
                    titolo="Torna all’agenda"
                    aFilo="sinistra"
                    onPress={() => tornaIndietro('/agenda')}
                    testID="torna-agenda"
                  />
                ) : null}
                {avviso.vedi ? (
                  <AzioneTesto
                    titolo="Vedi"
                    aFilo="sinistra"
                    etichetta="Vedi l’altro appuntamento nell’elenco del giorno"
                    onPress={() => {
                      const giorno = avviso.vedi as string;
                      const agenda = {
                        pathname: '/agenda',
                        params: { giorno, vista: 'elenco' },
                      } as const;
                      // Dalla scheda di un cliente l'agenda è un'altra scheda del menu.
                      if (cliente) router.navigate(agenda);
                      else router.dismissTo(agenda);
                    }}
                    testID="vedi-occupato"
                  />
                ) : null}
              </View>
            ) : soloLettura ? (
              <AvvisoInLinea tipo="informazione">
                Senza rete l’agenda si può solo guardare.
              </AvvisoInLinea>
            ) : null}
            <Pulsante
              titolo={titoloSalva}
              onPress={() => void salva()}
              inCaricamento={salvataggio.isPending && pannello === null}
              disattivato={
                soloLettura || !pronto || (serie && daCreare === 0) || Boolean(avviso?.tornaAgenda)
              }
              testID="salva-appuntamento"
            />
          </View>
        )
      }
    >
      <IntestazioneAppuntamento
        spostando={Boolean(spostando)}
        fisso={fisso?.modo}
        senzaTitolo={bassa && !spostando && !fisso}
      />
      {base && fuso ? (
        <StaiSpostando d={base} fuso={fuso} adesso={adesso} />
      ) : fisso && fuso ? (
        <StaiSpostando d={fisso.d} fuso={fuso} adesso={adesso} modo={fisso.modo} />
      ) : (
        <ChiViene
          scelta={chi}
          onCambia={setChi}
          mostraErrori={mostraErrori}
          onCerca={setCercando}
        />
      )}

      {!pronto ? (
        <GruppoSkeleton etichetta="Caricamento di servizi e barbieri">
          <RigaSceltaSkeleton />
          <RigaSceltaSkeleton />
          <RigaSceltaSkeleton />
        </GruppoSkeleton>
      ) : (
        <View>
          <RigaScelta
            icona="forbici"
            nome="Servizio"
            valore={
              servizio
                ? testoServizio(
                    servizio.nome,
                    barbiere?.durataMinuti ?? servizio.durataMinuti,
                    servizio.prezzoCentesimi,
                  )
                : null
            }
            onPress={() => setPannello({ tipo: 'servizio' })}
            testID="riga-servizio"
          />
          <RigaScelta
            icona="clienti"
            nome="Barbiere"
            valore={barbiere?.barbiere.nome ?? null}
            onPress={() => setPannello({ tipo: 'barbiere' })}
            testID="riga-barbiere"
          />
          <RigaScelta
            icona="orario"
            nome="Giorno e ora"
            valore={inizio ? testoQuando(inizio, fuso, adesso) : null}
            onPress={() => setPannello({ tipo: 'quando' })}
            motivo={servizio && barbiere ? undefined : 'Prima scegli servizio e barbiere'}
            separatore={Boolean(!spostando)}
            testID="riga-quando"
          />
          {spostando ? null : (
            <RigaScelta
              icona="sincronizza"
              nome="Si ripete"
              valore={
                !inizio
                  ? null
                  : ripete === null
                    ? 'Mai'
                    : giornoSettimana
                      ? testoCadenza(ripete, giornoSettimana)
                      : null
              }
              onPress={() => setPannello({ tipo: 'ripete' })}
              motivo={inizio ? undefined : 'Prima scegli giorno e ora'}
              separatore={serie}
              testID="riga-ripete"
            />
          )}
          {serie && primoGiorno && fino ? (
            <RigaScelta
              icona="data"
              nome="Fino al"
              valore={testoGiornoLungo(fino, annoAdesso)}
              onPress={() => setPannello({ tipo: 'fino' })}
              separatore={false}
              testID="riga-fino"
            />
          ) : null}
        </View>
      )}

      {serie && richiestaSerie && barbiere && inizio && fuso ? (
        <ProssimeDate
          lettura={anteprima}
          barbiere={barbiere.barbiere.nome}
          ora={oraNelSalone(inizio, fuso)}
          anno={annoAdesso}
        />
      ) : null}

      {senzaApp ? (
        <Testo stile="secondario" testID="nota-senza-app">
          Senza l’app non riceve avvisi. Se un giorno si registra, lo colleghi dalla scheda cliente.
        </Testo>
      ) : null}

      <PannelloDalBasso
        visibile={pannelloScelte}
        pieno={sceltaAperta?.tipo === 'quando'}
        onChiudi={() => setPannello(null)}
        titolo={
          sceltaAperta?.tipo === 'servizio'
            ? 'Servizio'
            : sceltaAperta?.tipo === 'barbiere'
              ? 'Barbiere'
              : sceltaAperta?.tipo === 'ripete'
                ? 'Si ripete'
                : sceltaAperta?.tipo === 'fino'
                  ? 'Fino al'
                  : 'Giorno e ora'
        }
      >
        {sceltaAperta?.tipo === 'servizio' ? (
          <SceltaServizio servizi={servizi} scelto={servizioId} onScegli={scegliServizio} />
        ) : sceltaAperta?.tipo === 'barbiere' ? (
          <RigheBarbiere
            barbieri={chiFa}
            scelto={barbiereId}
            onScegli={(id) => {
              setBarbiereId(id);
              setAvviso(null);
              setPannello(null);
            }}
          />
        ) : sceltaAperta?.tipo === 'quando' && servizio && barbiere && fuso && giornoMostrato ? (
          <SceltaQuando
            servizioId={servizio.id}
            barbiereId={barbiere.barbiere.id}
            nomeBarbiere={barbiere.barbiere.nome}
            fuso={fuso}
            giorno={giornoMostrato}
            inizio={inizio}
            ignora={spostando?.id ?? cambiando?.id ?? null}
            onGiorno={setGiorno}
            onScegli={(istante) => {
              setInizio(istante);
              setAvviso(null);
              setPannello(null);
            }}
          />
        ) : sceltaAperta?.tipo === 'ripete' && giornoSettimana ? (
          <SceltaCadenza
            giornoSettimana={giornoSettimana}
            senzaMai={Boolean(fisso)}
            scelta={ripete}
            onScegli={(c) => {
              setRipete(c);
              setAvviso(null);
              setPannello(null);
            }}
          />
        ) : sceltaAperta?.tipo === 'fino' && primoGiorno && fino ? (
          <SceltaFino
            primo={primoGiorno}
            fino={fino}
            anno={annoAdesso}
            onScegli={(g) => {
              setFinoScelto(g);
              setAvviso(null);
              setPannello(null);
            }}
          />
        ) : null}
      </PannelloDalBasso>

      <PannelloDalBasso
        visibile={pannello?.tipo === 'fuori_orario_serie'}
        onChiudi={() => setPannello(null)}
        chiudibile={!salvataggio.isPending}
        titolo={
          pannello?.tipo === 'fuori_orario_serie'
            ? pannello.fuori === 1
              ? `1 data è fuori dall’orario di ${barbiere?.barbiere.nome ?? 'questo barbiere'}`
              : `${pannello.fuori} date sono fuori dall’orario di ${barbiere?.barbiere.nome ?? 'questo barbiere'}`
            : undefined
        }
      >
        {pannello?.tipo === 'fuori_orario_serie' ? (
          <View style={{ gap: tema.spazio.m }}>
            <Testo colore="testoSecondario">
              Le segniamo lo stesso? Il barbiere le vede in agenda come fuori orario.
            </Testo>
            <Pulsante
              titolo={`Sì, segnale tutte (${pannello.libere + pannello.fuori})`}
              onPress={() => void salva({ fuoriOrarioOk: true })}
              inCaricamento={salvataggio.isPending}
              testID="serie-tutte"
            />
            {pannello.libere > 0 ? (
              <Pulsante
                titolo={
                  pannello.libere === 1
                    ? 'Solo quella in orario'
                    : `Solo le ${pannello.libere} in orario`
                }
                variante="secondario"
                disattivato={salvataggio.isPending}
                onPress={() => void salva({ fuoriOrarioOk: false })}
                testID="serie-in-orario"
              />
            ) : null}
          </View>
        ) : null}
      </PannelloDalBasso>

      <PannelloDalBasso
        visibile={pannello?.tipo === 'fuori_orario'}
        onChiudi={() => setPannello(null)}
        chiudibile={!salvataggio.isPending}
        titolo={pannello?.tipo === 'fuori_orario' ? pannello.titolo : undefined}
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            Lo segniamo lo stesso? Il barbiere lo vede in agenda come fuori orario.
          </Testo>
          <Pulsante
            titolo="Sì, segnalo"
            onPress={() => void salva({ fuoriOrarioOk: true })}
            inCaricamento={salvataggio.isPending}
            testID="conferma-fuori-orario"
          />
          <Pulsante
            titolo="Scelgo un’altra ora"
            variante="secondario"
            disattivato={salvataggio.isPending}
            onPress={() => {
              // Due pannelli non si aprono uno sull'altro: si chiude e si torna alla riga.
              setInizio(null);
              setPannello(null);
            }}
          />
        </View>
      </PannelloDalBasso>

      <PannelloDalBasso
        visibile={pannello?.tipo === 'telefono'}
        onChiudi={() => setPannello(null)}
        chiudibile={!salvataggio.isPending}
        titolo="Questo telefono c’è già"
      >
        <View style={{ gap: tema.spazio.m }}>
          {pannello?.tipo === 'telefono'
            ? pannello.gia.map((g) => (
                <Pulsante
                  key={`${g.tipo}:${g.id}`}
                  titolo={`Sì, è ${g.nome}`}
                  disattivato={salvataggio.isPending}
                  onPress={() => {
                    const scelta: SceltaChi = {
                      tipo: g.tipo,
                      id: g.id,
                      nome: g.nome,
                      riga: g.tipo === 'app' ? 'Cliente con l’app' : 'Senza app',
                    };
                    setChi(scelta);
                    if (serie) {
                      // Per un fisso le date cambiano con il cliente (le sue ore già prese):
                      // prima l'anteprima nuova, poi si salva.
                      setPannello(null);
                      return;
                    }
                    void salva({ chi: scelta });
                  }}
                  testID={`e-lui-${g.id}`}
                />
              ))
            : null}
          <Pulsante
            titolo="No, è un’altra persona"
            variante="secondario"
            inCaricamento={salvataggio.isPending}
            onPress={() => void salva({ creaComunque: true })}
            testID="altra-persona"
          />
        </View>
      </PannelloDalBasso>

      <PannelloDalBasso
        visibile={salvato !== null}
        onChiudi={() => salvato && dopoIlSalvataggio(salvato)}
        titolo="Appuntamento fisso salvato"
      >
        {salvato ? (
          <View style={{ gap: tema.spazio.m }} testID="fisso-salvato">
            <Testo>{salvato.testo}</Testo>
            <Pulsante
              titolo={cliente ? 'Torna alla scheda' : 'Vai all’agenda'}
              onPress={() => dopoIlSalvataggio(salvato)}
              testID="vai-agenda"
            />
          </View>
        ) : null}
      </PannelloDalBasso>
    </SchermataModulo>
  );
}

/** Quanto serve (punti) per titolo, campo, nome nuovo, primo cliente trovato e pulsante. */
const altezzaPrimoCliente = 440;

function IntestazioneAppuntamento({
  spostando,
  fisso,
  senzaTitolo,
}: {
  spostando: boolean;
  fisso?: ModoFisso;
  senzaTitolo?: boolean;
}) {
  const [etichetta, titolo] = spostando
    ? ['Sposta l’appuntamento', 'Dove lo sposti?']
    : fisso === 'cambia'
      ? ['Appuntamento fisso', 'Cosa cambia?']
      : fisso === 'rinnova'
        ? ['Appuntamento fisso', 'Rinnova.']
        : ['Nuovo appuntamento', 'Chi viene?'];
  return (
    <View style={{ gap: tema.spazio.m }}>
      <Testata etichetta={etichetta} onIndietro={() => tornaIndietro('/agenda')} />
      {senzaTitolo ? null : <Intestazione titolo={titolo} livello="l" />}
    </View>
  );
}

/**
 * "Stai spostando": per chi è e quando è adesso, perché resti chiaro cosa si sta cambiando. Per un
 * fisso: "Cambi da questo in poi" (con l'appuntamento da cui parte) o "Rinnovi" (con la cadenza).
 */
function StaiSpostando({
  d,
  fuso,
  adesso,
  modo,
}: {
  d: DettaglioAppuntamento;
  fuso: string;
  adesso: Date;
  modo?: ModoFisso;
}) {
  const nome = nomeDelCliente(d.cliente);
  const quando =
    modo === 'rinnova' && d.serie
      ? testoCadenza(d.serie.ogniSettimane, d.serie.giornoSettimana)
      : testoQuando(d.inizio, fuso, adesso);
  const cosa =
    modo === 'cambia'
      ? 'Cambi da questo in poi'
      : modo === 'rinnova'
        ? 'Rinnovi'
        : 'Stai spostando';
  return (
    <Card
      testID="stai-spostando"
      etichetta={`${cosa} l’appuntamento ${modo ? 'fisso ' : ''}di ${nome}, ${quando}, ${d.servizio} con ${d.barbiere}`}
      filo="oro"
    >
      <Testo stile="secondario">{cosa}</Testo>
      <Testo stile="riga">{nome}</Testo>
      <Testo stile="secondario">{`${quando}, ${d.servizio} con ${nomeIntero(d.barbiere)}`}</Testo>
    </Card>
  );
}

/**
 * I testi di `erroreDelSalone` pensati per un appuntamento che c'è già, adattati al nuovo:
 * `non_trovato` qui è il cliente, e dopo un errore di rete il salvataggio può essere arrivato lo
 * stesso (risposta persa), quindi prima di riprovare si guarda l'agenda.
 */
export function messaggioDopoErrore(e: ErroreSalone, spostando: boolean): ErroreSalone {
  if (spostando) return e;
  if (e.codice === 'non_trovato') {
    return {
      ...e,
      titolo: 'Questo cliente non c’è più',
      testo: 'Nel frattempo l’account o la scheda sono stati eliminati. Cerca di nuovo chi viene.',
    };
  }
  if (e.azione === 'rete') {
    return {
      ...e,
      testo:
        'Il salvataggio potrebbe essere arrivato lo stesso: prima di riprovare, guarda l’agenda.',
    };
  }
  return e;
}

/** "12:30": l'ora dell'appuntamento nel fuso del salone, uguale per tutte le date della serie. */
function oraNelSalone(istante: Date, fuso: string): string {
  const p = partiNelFuso(istante, fuso);
  return formattaOra(p.ore, p.minuti);
}

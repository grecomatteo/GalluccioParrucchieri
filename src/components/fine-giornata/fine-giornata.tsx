// "Chi è venuto?" (schermata 29): gli appuntamenti già iniziati di un giorno, tutti segnati come
// venuti; si toglie chi è mancato e si conferma. I conti e i testi stanno in
// src/lib/gestionale/fine-giornata.ts, le regole nel database (migrazione 0054).
import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { PilloleBarbieri } from '@/components/agenda/testata-agenda';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione, Sezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testata } from '@/components/testata';
import { Testo, Titolo } from '@/components/testo';
import {
  contoFineGiornata,
  daMandare,
  erroreDelSalone,
  giornoBreve,
  testoConto,
  testoCorrezione,
  testoEsitoConferma,
  testoGiorniRimasti,
  testoSaltati,
  useConfermaGiornata,
  useCorreggiPresenza,
  useFineGiornata,
  useGiornateDaConfermare,
  useSoloLettura,
  venuto,
  type EsitoConferma,
  type OltreLimite,
  type RigaFineGiornata,
  type Scelte,
} from '@/lib/gestionale';
import { giornoNelSalone, titoloGiorno } from '@/lib/gestionale/giorni';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { formattaOra, partiNelFuso } from '@/lib/salone/fuso';
import { tema } from '@/theme';

import { RigaPresenza } from './riga-presenza';

export type PropsFineGiornata = {
  /** AAAA-MM-GG. */
  giorno: string;
  oggi: string;
  fuso: string;
  proprietario: boolean;
  attiva: boolean;
};

type Fatta = {
  giorno: string;
  esito: EsitoConferma;
  /** I nomi di chi era in lista: chi è stato saltato può non esserci più nella rilettura. */
  nomi: Record<string, string>;
};
type Messaggio = { giorno: string; errore: boolean; testo: string };

const nessuno: readonly RigaFineGiornata[] = [];
const quantiOltreSubito = 5;

function apriGiorno(giorno: string) {
  router.setParams({ giorno });
}

export function FineGiornata({ giorno, oggi, fuso, proprietario, attiva }: PropsFineGiornata) {
  const lettura = useFineGiornata(giorno, { attiva });
  const daConfermare = useGiornateDaConfermare({ attiva });
  const soloLettura = useSoloLettura();
  const spazioSotto = useSpazioSottoIlMenu();
  const conferma = useConfermaGiornata();
  // Un secondo tocco prima del ridisegno non manda una seconda conferma.
  const inVolo = useRef(false);

  // Le scelte valgono per id: cambiando giorno e tornando si ritrovano, e una rilettura non le tocca.
  const [scelte, setScelte] = useState<Scelte>({});
  const [filtro, setFiltro] = useState('tutti');
  const [fatta, setFatta] = useState<Fatta | null>(null);
  const [messaggio, setMessaggio] = useState<Messaggio | null>(null);
  const [aperta, setAperta] = useState<string | null>(null);
  // Chi c'era alla prima lettura di ogni giorno: chi arriva dopo è segnato "Nuovo".
  const [viste, setViste] = useState<Record<string, readonly string[]>>({});

  const dati = lettura.data;
  if (dati && !viste[giorno]) {
    setViste({ ...viste, [giorno]: dati.righe.map((r) => r.id) });
  }
  const conosciute = useMemo(() => new Set(viste[giorno]), [viste, giorno]);

  const righe = dati?.righe ?? nessuno;
  const barbieri = useMemo(() => {
    const per = new Map<string, { nome: string; quanti: number }>();
    for (const r of righe) {
      per.set(r.barbiereId, {
        nome: r.barbiere,
        quanti: (per.get(r.barbiereId)?.quanti ?? 0) + 1,
      });
    }
    return [...per].map(([id, b]) => ({ id, ...b }));
  }, [righe]);
  // Un barbiere che in questo giorno non c'è vale "Tutti".
  const scelto = proprietario ? barbieri.find((b) => b.id === filtro) : undefined;
  const mostrate = scelto ? righe.filter((r) => r.barbiereId === scelto.id) : righe;
  const conto = contoFineGiornata(mostrate, scelte);
  const siPuo = dati?.siPuo === true;
  const futuro = giorno > oggi;
  const daFare = siPuo && conto.totale > 0;
  const esito = fatta?.giorno === giorno ? fatta : null;

  const giorni = useMemo(
    () => [...new Set([...(daConfermare.data?.giornate.map((g) => g.giorno) ?? []), oggi])].sort(),
    [daConfermare.data, oggi],
  );
  const prima = giorni.filter((g) => g < giorno).at(-1);
  const dopo = giorni.find((g) => g > giorno);
  const altroDaFare = daConfermare.data?.giornate.find(
    (g) => g.giorno !== giorno && g.giorno < oggi,
  );

  const scegli = useCallback((id: string, v: boolean) => setScelte((s) => ({ ...s, [id]: v })), []);
  const apri = useCallback((id: string) => setAperta(id), []);

  function invia() {
    if (inVolo.current || !daFare || soloLettura) return;
    inVolo.current = true;
    setMessaggio(null);
    setFatta(null);
    const nomi = Object.fromEntries(mostrate.map((r) => [r.id, r.cliente ?? 'Cliente']));
    conferma.mutate(
      { giorno, ...daMandare(mostrate, scelte) },
      {
        onSuccess: (e) => setFatta({ giorno, esito: e, nomi }),
        onError: (errore) => setMessaggio({ giorno, errore: true, testo: testoErrore(errore) }),
        onSettled: () => {
          inVolo.current = false;
        },
      },
    );
  }

  const avviso = messaggio?.giorno === giorno ? messaggio : null;
  // Finita la giornata: il prossimo giorno rimasto indietro, o di nuovo l'agenda.
  const prossimo =
    !esito || esito.esito.restano > 0
      ? null
      : altroDaFare
        ? {
            titolo: `Vai a ${giornoBreve(altroDaFare.giorno).toLowerCase()}`,
            vai: () => apriGiorno(altroDaFare.giorno),
          }
        : { titolo: 'Torna all’agenda', vai: () => tornaIndietro('/agenda') };

  const rigaAperta = righe.find((r) => r.id === aperta) ?? null;
  const oltre = proprietario ? (daConfermare.data?.oltreLimite ?? []) : [];

  return (
    <SchermataModulo
      spazioInFondo={spazioSotto}
      // L'esito sta in cima: chi ha confermato dal fondo di una lista lunga lo vede subito.
      inCimaQuando={esito?.esito}
      piede={
        avviso || daFare || prossimo ? (
          <>
            {avviso ? (
              <AvvisoInLinea tipo={avviso.errore ? 'errore' : 'informazione'}>
                {avviso.testo}
              </AvvisoInLinea>
            ) : null}
            {daFare ? (
              <>
                <Testo
                  stile="secondario"
                  accessibilityLiveRegion="polite"
                  style={{ textAlign: 'center' }}
                  testID="fine-giornata-conto"
                >
                  {testoConto(conto)}
                </Testo>
                <Pulsante
                  titolo={scelto ? `Conferma ${scelto.nome}` : 'Conferma la giornata'}
                  onPress={invia}
                  disattivato={soloLettura}
                  inCaricamento={conferma.isPending}
                  testID="fine-giornata-conferma"
                />
              </>
            ) : prossimo ? (
              <Pulsante titolo={prossimo.titolo} onPress={prossimo.vai} />
            ) : null}
          </>
        ) : undefined
      }
    >
      <Testata etichetta="Fine giornata" onIndietro={() => tornaIndietro('/agenda')} />
      <Titolo livello="l">Chi è venuto?</Titolo>
      <GiornoConFrecce giorno={giorno} oggi={oggi} prima={prima} dopo={dopo} />

      {soloLettura && dati ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete si può solo guardare. Le tue scelte restano qui finché non esci.
        </AvvisoInLinea>
      ) : null}
      {esito ? (
        <EsitoGiornata
          fatta={esito}
          altriDopo={(dati?.nonIniziati ?? 0) > 0}
          onRivedi={() => {
            setFatta(null);
            setFiltro('tutti');
          }}
        />
      ) : null}

      {dati ? (
        <>
          <Spiegazione
            daFare={daFare}
            futuro={futuro}
            oltreIlLimite={!siPuo && !futuro}
            vuota={righe.length === 0}
            conferma={esito !== null}
            nonIniziati={dati.nonIniziati}
            scadenza={daFare ? testoGiorniRimasti(dati.giorniRimasti) : null}
            proprietario={proprietario}
          />
          {proprietario && barbieri.length > 1 ? (
            <PilloleBarbieri
              barbieri={[
                { id: 'tutti', nome: `Tutti · ${righe.length}` },
                ...barbieri.map((b) => ({ id: b.id, nome: `${b.nome} · ${b.quanti}` })),
              ]}
              scelto={scelto?.id ?? 'tutti'}
              onScegli={setFiltro}
            />
          ) : null}
          {mostrate.length > 0 ? (
            <View testID="fine-giornata-righe">
              {mostrate.map((r) => (
                <RigaPresenza
                  key={r.id}
                  riga={r}
                  fuso={fuso}
                  venuto={venuto(r, scelte)}
                  nuova={!r.confermato && viste[giorno] !== undefined && !conosciute.has(r.id)}
                  modo={
                    r.confermato
                      ? siPuo || proprietario
                        ? 'correggi'
                        : 'leggi'
                      : siPuo
                        ? 'scegli'
                        : proprietario
                          ? 'segna'
                          : 'leggi'
                  }
                  disattivata={soloLettura}
                  onScegli={scegli}
                  onApri={apri}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : lettura.isError ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="fine-giornata-errore" />
      ) : (
        <FineGiornataSkeleton />
      )}

      {oltre.length > 0 ? <OltreIlLimite righe={oltre} fuso={fuso} /> : null}

      <Correzione
        riga={rigaAperta}
        giorno={giorno}
        onChiudi={() => setAperta(null)}
        onEsito={(testo, errore) => {
          setAperta(null);
          setFatta(null);
          setMessaggio({ giorno, errore, testo });
        }}
      />
    </SchermataModulo>
  );
}

function testoErrore(errore: unknown): string {
  const e = erroreDelSalone(errore);
  // Il testo comune parla del "non venuto" segnato prima dell'ora: qui è un orario spostato intanto.
  if (e.codice === 'non_ancora_iniziato') {
    return 'Un appuntamento è stato spostato e non è ancora iniziato. Guarda la lista aggiornata e riprova.';
  }
  if (e.azione === 'rete') {
    return 'Connessione assente o lenta. Riprova: se la conferma era già arrivata, non cambia niente.';
  }
  return `${e.titolo}. ${e.testo}`;
}

function GiornoConFrecce({
  giorno,
  oggi,
  prima,
  dopo,
}: {
  giorno: string;
  oggi: string;
  prima: string | undefined;
  dopo: string | undefined;
}) {
  return (
    // Quando giorno e frecce non stanno in riga (schermo strettissimo, testo grande) vanno a capo.
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: tema.spazio.xs,
      }}
    >
      <Testo
        stile="riga"
        style={{ flexGrow: 1, flexShrink: 1 }}
        accessibilityLiveRegion="polite"
        testID="fine-giornata-giorno"
      >
        {giorno === oggi ? `Oggi · ${titoloGiorno(giorno)}` : titoloGiorno(giorno)}
      </Testo>
      {prima || dopo ? (
        <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
          <Freccia icona="indietro" verso={prima} etichetta="Giorno prima" />
          <Freccia icona="avanti" verso={dopo} etichetta="Giorno dopo" />
        </View>
      ) : null}
    </View>
  );
}

function Freccia({
  icona,
  verso,
  etichetta,
}: {
  icona: 'indietro' | 'avanti';
  verso: string | undefined;
  etichetta: string;
}) {
  return (
    <Pressable
      onPress={() => verso && apriGiorno(verso)}
      disabled={!verso}
      accessibilityRole="button"
      accessibilityLabel={verso ? `${etichetta}: ${titoloGiorno(verso)}` : etichetta}
      aria-disabled={!verso}
      testID={`fine-giornata-${icona}`}
      style={({ pressed }) => ({
        width: tema.misura.areaToccabileMinima,
        height: tema.misura.areaToccabileMinima,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: !verso ? tema.opacita.disattivato : pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} decorativa />
    </Pressable>
  );
}

function Spiegazione({
  daFare,
  futuro,
  oltreIlLimite,
  vuota,
  conferma,
  nonIniziati,
  scadenza,
  proprietario,
}: {
  daFare: boolean;
  futuro: boolean;
  oltreIlLimite: boolean;
  vuota: boolean;
  /** C'è già l'esito della conferma appena fatta: non serve dirlo due volte. */
  conferma: boolean;
  nonIniziati: number;
  scadenza: string | null;
  proprietario: boolean;
}) {
  const frasi = [
    futuro
      ? 'Questo giorno deve ancora venire.'
      : vuota
        ? nonIniziati > 0
          ? null
          : 'Nessun appuntamento in questo giorno.'
        : oltreIlLimite
          ? proprietario
            ? 'È passato il tempo per confermare la giornata intera: puoi ancora sistemare un appuntamento alla volta.'
            : 'È passato il tempo per confermare questo giorno. Se manca qualcosa, chiedi al proprietario.'
          : daFare
            ? 'Abbiamo segnato tutti come venuti: togli chi è mancato.'
            : conferma
              ? null
              : 'Giornata confermata.',
    !futuro && nonIniziati > 0
      ? nonIniziati === 1
        ? 'Un appuntamento deve ancora cominciare: lo confermi dopo.'
        : `${nonIniziati} appuntamenti devono ancora cominciare: li confermi dopo.`
      : null,
    scadenza,
  ].filter(Boolean);
  if (frasi.length === 0) return null;
  return (
    <Testo colore="testoSecondario" testID="fine-giornata-spiegazione">
      {frasi.join(' ')}
    </Testo>
  );
}

function EsitoGiornata({
  fatta,
  altriDopo,
  onRivedi,
}: {
  fatta: Fatta;
  /** Oggi ci sono ancora appuntamenti da cominciare: la giornata non è finita. */
  altriDopo: boolean;
  onRivedi: () => void;
}) {
  const { esito, nomi } = fatta;
  const saltati = testoSaltati(esito.saltati, nomi);
  const conto = testoEsitoConferma(esito);
  const restano =
    esito.restano === 0
      ? null
      : esito.restano === 1
        ? 'Resta 1 appuntamento da confermare.'
        : `Restano ${esito.restano} appuntamenti da confermare.`;
  return (
    <View
      testID="fine-giornata-esito"
      style={{
        gap: tema.spazio.s,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.card,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <View accessible accessibilityLiveRegion="polite" style={{ gap: tema.spazio.xxs }}>
        <Testo stile="riga">{restano || altriDopo ? 'Confermati.' : 'Giornata confermata.'}</Testo>
        {[conto, ...saltati, restano].filter(Boolean).map((riga) => (
          <Testo key={riga} stile="secondario">
            {riga}
          </Testo>
        ))}
      </View>
      {restano ? (
        <Pillola titolo="Rivedi" onPress={onRivedi} style={{ alignSelf: 'flex-start' }} />
      ) : null}
    </View>
  );
}

/**
 * Cambiare idea su un appuntamento solo: già confermato ("Correggi") o rimasto indietro oltre il
 * limite ("Segna", solo il proprietario).
 */
function Correzione({
  riga,
  giorno,
  onChiudi,
  onEsito,
}: {
  riga: RigaFineGiornata | null;
  giorno: string;
  onChiudi: () => void;
  onEsito: (testo: string, errore: boolean) => void;
}) {
  const correggi = useCorreggiPresenza();
  const inVolo = useRef(false);
  const cliente = riga?.cliente ?? 'Cliente';

  function manda(eVenuto: boolean) {
    if (!riga || inVolo.current) return;
    inVolo.current = true;
    correggi.mutate(
      { id: riga.id, venuto: eVenuto, versione: riga.versione, giorno },
      {
        onSuccess: (e) => onEsito(testoCorrezione(cliente, eVenuto, e.timbro), false),
        onError: (errore) => onEsito(testoErrore(errore), true),
        onSettled: () => {
          inVolo.current = false;
        },
      },
    );
  }

  const eraVenuto = riga?.stato === 'svolto';
  return (
    <PannelloDalBasso
      visibile={riga !== null}
      onChiudi={onChiudi}
      chiudibile={!correggi.isPending}
      titolo={
        !riga
          ? undefined
          : !riga.confermato
            ? `${cliente} è venuto?`
            : eraVenuto
              ? 'Non è venuto?'
              : 'Era venuto?'
      }
    >
      {riga ? (
        <View style={{ gap: tema.spazio.m }}>
          <Testo>
            {!riga.confermato
              ? 'Se è venuto prende il timbro, a meno che la carta sia già piena.'
              : eraVenuto
                ? `${cliente} è segnato come venuto. Se ha preso il timbro, lo togliamo dalla carta.`
                : `${cliente} è segnato come non venuto. Se la carta non è piena, prende il timbro.`}
          </Testo>
          {riga.confermato ? (
            <Pulsante
              titolo={eraVenuto ? 'Segna come non venuto' : 'Segna come venuto'}
              onPress={() => manda(!eraVenuto)}
              inCaricamento={correggi.isPending}
              testID="correzione-conferma"
            />
          ) : (
            <>
              <Pulsante
                titolo="Sì, è venuto"
                onPress={() => manda(true)}
                inCaricamento={correggi.isPending}
                testID="correzione-venuto"
              />
              <Pulsante
                titolo="No, è mancato"
                variante="secondario"
                onPress={() => manda(false)}
                disattivato={correggi.isPending}
                testID="correzione-mancato"
              />
            </>
          )}
          <Pulsante
            titolo="Lascia com’è"
            variante="secondario"
            onPress={onChiudi}
            disattivato={correggi.isPending}
          />
        </View>
      ) : null}
    </PannelloDalBasso>
  );
}

/** Rimasti senza conferma oltre il limite, dal più recente: un tocco apre il loro giorno. */
function OltreIlLimite({ righe, fuso }: { righe: readonly OltreLimite[]; fuso: string }) {
  const [tutte, setTutte] = useState(false);
  const mostrate = tutte ? righe : righe.slice(0, quantiOltreSubito);
  return (
    <Sezione titolo="Oltre il limite" testID="fine-giornata-oltre">
      <Testo stile="secondario">
        Non si confermano più insieme e sono senza timbro. Apri il giorno per sistemarli uno alla
        volta.
      </Testo>
      <GruppoRighe>
        {mostrate.map((r, i) => {
          const quando = new Date(r.inizio);
          const giorno = giornoNelSalone(quando, fuso);
          const p = partiNelFuso(quando, fuso);
          return (
            <RigaDiElenco
              key={r.id}
              titolo={r.cliente ?? 'Cliente'}
              sottotitolo={
                giorno ? `${titoloGiorno(giorno)} · ${formattaOra(p.ore, p.minuti)}` : undefined
              }
              onPress={giorno ? () => apriGiorno(giorno) : undefined}
              separatore={i < mostrate.length - 1}
            />
          );
        })}
      </GruppoRighe>
      {righe.length > mostrate.length ? (
        <Pillola
          titolo={`Mostra tutti (${righe.length})`}
          onPress={() => setTutte(true)}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}
    </Sezione>
  );
}

export function FineGiornataSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento della giornata">
      <View style={{ gap: tema.spazio.s }}>
        {[0, 1, 2, 3, 4].map((n) => (
          <Skeleton key={n} altezza={tema.misura.areaToccabileMinima + tema.spazio.m} />
        ))}
      </View>
    </GruppoSkeleton>
  );
}

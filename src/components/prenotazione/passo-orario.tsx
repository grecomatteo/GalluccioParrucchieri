// Passo 2 (schermate 11 e 12): "Con chi, quando?". In alto i barbieri che fanno il servizio, con
// "Chiunque" per primo. Con un barbiere: la card del primo posto libero, la striscia dei giorni
// che hanno almeno un orario (14 giorni alla volta, i successivi scorrendo) e gli orari divisi in
// mattina e pomeriggio. Con "Chiunque": i primi posti liberi di tutti e "Scegli tu giorno e ora".
// Scelto un orario, la barra in basso lo riassume e "Conferma" prenota.
// Tutte le date e le ore sono nel fuso del salone; gli orari si rileggono ogni minuto finché il
// passo è in vista e al ritorno in primo piano (src/lib/dati/client.ts).
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, PixelRatio, ScrollView, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { BarraRiepilogo } from '@/components/barra-riepilogo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Pillola } from '@/components/pillola';
import { PrimoPosto } from '@/components/primo-posto';
import { Pulsante } from '@/components/pulsante';
import { RigaPostoLibero, RigaPostoLiberoSkeleton } from '@/components/riga-posto-libero';
import { SceltaBarbiere, SceltaBarbiereSkeleton } from '@/components/scelta-barbiere';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { GiorniSkeleton, TesseraGiorno } from '@/components/tessera-giorno';
import { OrariSkeleton, TesseraOrario } from '@/components/tessera-orario';
import { Etichetta, Testo } from '@/components/testo';
import { adessoServer } from '@/lib/orologio';
import {
  dataLocale,
  erroreDiPrenotazione,
  etichettaGiorno,
  etichettaOrario,
  orariDellePagine,
  postiDelGiorno,
  quandoBreve,
  quandoInFrase,
  quandoPostoLibero,
  raggruppaPerGiorno,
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
import { urlFoto, useBarbieri, type Barbiere } from '@/lib/salone';
import { formattaOra, nomeMese, partiNelFuso, siglaGiorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

import { PannelloErrore } from './pannello-errore';
import { SchermataPasso } from './schermata-passo';

/** Valore del parametro `barbiere` per "Chiunque". */
export const chiunque = 'chiunque';

const orariPerRiga = 3;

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
};

type Scelta = { inizio: Date; barbieri: string[] };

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
}: PropsPassoOrario) {
  const inVista = useIsFocused();
  const servizi = useServizi();
  const barbieriServizi = useBarbieriServizi();
  const barbieriSalone = useBarbieri();
  const regole = useRegole();
  const prenotazione = usePrenota();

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
  const barbieri: Barbiere[] = (barbieriSalone.data ?? []).filter((b) => chiFa?.has(b.id));
  const ordine = barbieri.map((b) => b.id);
  const nomi = new Map(barbieri.map((b) => [b.id, b.nome]));
  const barbiere = chiFa?.has(parametroBarbiere) ? parametroBarbiere : null;

  const [calendarioConChiunque, setCalendarioConChiunque] = useState(false);
  const vistaPrimi = barbiere === null && !calendarioConChiunque;
  const [giorno, setGiorno] = useState<string | null>(null);
  const [scelta, setScelta] = useState<Scelta | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [errore, setErrore] = useState<ErrorePrenotazione | null>(null);
  const inviando = useRef(false);

  const fuso = regole.data?.fuso;
  const pronti = servizio !== undefined && chiFa !== undefined && !servizioNonValido;
  const richiesta = pronti ? { servizio: idServizio, barbiere } : null;
  const primi = usePrimiPostiLiberi(richiesta, { aggiorna: inVista });
  const orari = useOrariLiberi(vistaPrimi ? null : richiesta, regole.data, { aggiorna: inVista });

  const giorni: GiornoLibero[] =
    fuso && orari.data ? raggruppaPerGiorno(orariDellePagine(orari.data.pages), fuso, ordine) : [];
  const giornoAperto = giorni.find((g) => g.chiave === giorno) ?? giorni[0] ?? null;
  const primiOrdinati = [...(primi.data ?? [])].sort(
    (a, b) => a.inizio.getTime() - b.inizio.getTime(),
  );

  // Un orario scelto che dopo una rilettura non è più libero si toglie, e lo si dice.
  const sceltaLibera =
    scelta === null ||
    (vistaPrimi
      ? primi.data === undefined ||
        primi.data.some(
          (o) =>
            o.inizio.getTime() === scelta.inizio.getTime() && scelta.barbieri[0] === o.barbiereId,
        )
      : orari.data === undefined ||
        giorni.some((g) =>
          [...g.mattina, ...g.pomeriggio].some(
            (o) => o.inizio.getTime() === scelta.inizio.getTime(),
          ),
        ) ||
        // Preso dal "Primo posto libero": è ancora il primo, anche se il suo blocco non è letto.
        (primi.data ?? []).some((o) => o.inizio.getTime() === scelta.inizio.getTime()));
  // Senza effetti: la scelta persa vale "nessuna scelta" finché il cliente non ne fa un'altra.
  const sceltaPersa = scelta !== null && !sceltaLibera && !prenotazione.isPending;
  const sceltaValida = sceltaPersa ? null : scelta;
  const messaggio = sceltaPersa
    ? 'L’orario che avevi scelto non è più libero: scegline un altro.'
    : avviso;

  function cambiaBarbiere(nuovo: string) {
    setScelta(null);
    setGiorno(null);
    setAvviso(null);
    setCalendarioConChiunque(false);
    onCambiaBarbiere(nuovo);
  }

  function scegli(s: Scelta, chiaveGiorno?: string) {
    setAvviso(null);
    setScelta(s);
    if (chiaveGiorno) setGiorno(chiaveGiorno);
  }

  function rileggi() {
    void primi.refetch();
    if (!vistaPrimi) void orari.refetch();
  }

  function conferma() {
    if (!sceltaValida || inviando.current) return;
    inviando.current = true;
    prenotazione.mutate(
      { servizio: idServizio, inizio: sceltaValida.inizio, barbieri: sceltaValida.barbieri },
      {
        onSuccess: ({ id, barbiere: assegnato }) =>
          onPrenotato({ id, barbiere: assegnato, inizio: sceltaValida.inizio }),
        // Dopo un successo il blocco resta: la schermata se ne va, e un tocco in più nel
        // frattempo non deve prenotare una seconda volta.
        onError: (e) => {
          inviando.current = false;
          setErrore(erroreDiPrenotazione(e));
        },
      },
    );
  }

  function agisci(azione: AzioneErrore) {
    setErrore(null);
    switch (azione) {
      case 'orario_preso':
      case 'ricarica':
        setScelta(null);
        rileggi();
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
    sceltaValida && servizio && fuso ? (
      <BarraRiepilogo
        titolo={quandoBreve(sceltaValida.inizio, fuso)}
        sottotitolo={[servizio.nome, nomeScelto || 'Chiunque', `${servizio.durataMinuti} min`].join(
          ' · ',
        )}
        azione="Conferma"
        onAzione={conferma}
        inCaricamento={prenotazione.isPending}
        testID="barra-riepilogo"
      />
    ) : null;

  const giorniPrenotabili = regole.data?.giorniPrenotabili;
  const nessunPosto = giorniPrenotabili
    ? `Nessun posto libero nei prossimi ${giorniPrenotabili} giorni.`
    : 'Nessun posto libero nei giorni prenotabili.';

  const erroreBase = servizi.isError || barbieriServizi.isError || regole.isError;

  return (
    <SchermataPasso passo={2} titolo="Con chi, quando?" onIndietro={onIndietro} piede={piede}>
      {erroreBase ? (
        <ErroreSezione
          onRiprova={() => {
            void servizi.refetch();
            void barbieriServizi.refetch();
            void regole.refetch();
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
                  foto={urlFoto(b.fotoPercorso, pixel(tema.misura.avatar))}
                  selezionato={barbiere === b.id}
                  onPress={() => cambiaBarbiere(b.id)}
                />
              ))}
            </GruppoScelte>
          </ScrollView>

          {messaggio ? <AvvisoInLinea tipo="informazione">{messaggio}</AvvisoInLinea> : null}

          {vistaPrimi ? (
            <PrimiPosti
              stato={primi}
              fuso={fuso}
              nomi={nomi}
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
              primo={barbiere ? primiOrdinati[0] : undefined}
              primoInCaricamento={barbiere !== null && primi.isPending}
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
      <PannelloErrore errore={errore} onAzione={agisci} onChiudi={() => setErrore(null)} />
    </SchermataPasso>
  );
}

// --- "Chiunque": i primi posti liberi di tutti -------------------------------------------------

function PrimiPosti({
  stato,
  fuso,
  nomi,
  scelta,
  nessunPosto,
  onPrendi,
  onCalendario,
}: {
  stato: ReturnType<typeof usePrimiPostiLiberi>;
  fuso: string | undefined;
  nomi: Map<string, string>;
  scelta: Scelta | null;
  nessunPosto: string;
  onPrendi: (o: { inizio: Date; barbiereId: string }) => void;
  onCalendario: () => void;
}) {
  if (stato.isError) return <ErroreSezione onRiprova={() => void stato.refetch()} />;
  const posti = [...(stato.data ?? [])]
    .filter((o) => nomi.has(o.barbiereId))
    .sort((a, b) => a.inizio.getTime() - b.inizio.getTime());
  return (
    <View style={{ gap: tema.spazio.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xs }}>
        <Etichetta colore="oro">I primi posti liberi</Etichetta>
      </View>
      {stato.isPending || !fuso ? (
        <GruppoSkeleton etichetta="Caricamento dei posti liberi">
          {[0, 1, 2].map((i) => (
            <RigaPostoLiberoSkeleton key={i} />
          ))}
        </GruppoSkeleton>
      ) : posti.length === 0 ? (
        <Testo colore="testoSecondario" accessibilityLiveRegion="polite">
          {`${nessunPosto} Chiama o scrivi al salone: a volte si libera un posto.`}
        </Testo>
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
  primoInCaricamento,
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
  primoInCaricamento: boolean;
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
        <Testo colore="testoSecondario" accessibilityLiveRegion="polite">
          {barbiere
            ? `${nessunPosto} Prova con un altro barbiere o con Chiunque.`
            : `${nessunPosto} Chiama o scrivi al salone: a volte si libera un posto.`}
        </Testo>
        {barbiere ? <Pillola titolo="Prova con Chiunque" onPress={onChiunque} /> : null}
      </View>
    );
  }

  return (
    <View style={{ gap: tema.spazio.traGruppi }}>
      {barbiere ? (
        primoInCaricamento ? (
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
  // Il primo blocco può non avere giorni (salone chiuso due settimane): si legge il successivo.
  useEffect(() => {
    if (giorni.length === 0 && stato.hasNextPage && !stato.isFetchingNextPage) {
      void stato.fetchNextPage();
    }
  }, [giorni.length, stato]);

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
          horizontal
          data={giorni}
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
      {stato.isError ? (
        <AvvisoInLinea tipo="informazione">
          Non riesco a caricare altri giorni: riprova tra poco.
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
  const [larghezza, setLarghezza] = useState(0);
  const gap = tema.spazio.s;
  const lato = larghezza > 0 ? (larghezza - gap * (orariPerRiga - 1)) / orariPerRiga : undefined;
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Testo stile="secondario">{nome}</Testo>
      <GruppoScelte nome={`Orari: ${nome.toLowerCase()}`}>
        <View
          onLayout={(e) => setLarghezza(e.nativeEvent.layout.width)}
          style={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap }}
        >
          {orari.map((o) => (
            <TesseraOrario
              key={o.inizio.getTime()}
              ora={formattaOra(o.ore, o.minuti)}
              selezionato={scelta?.inizio.getTime() === o.inizio.getTime()}
              onPress={() => onOrario(o)}
              etichetta={etichettaOrario({ ...giorno.parti, ore: o.ore, minuti: o.minuti })}
              style={lato ? { width: lato } : { flexGrow: 1 }}
            />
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

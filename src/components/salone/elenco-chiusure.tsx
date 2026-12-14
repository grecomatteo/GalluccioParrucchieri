// Chiusure e assenze (schermata 38, parte sotto gli orari): in corso e prossime, con quanti clienti
// sono stati avvisati e quanti sono da chiamare; le passate (ultimi 30 giorni) in una sezione
// chiusa; le festività dell'anno dopo da chiudere in blocco. Il proprietario tocca una chiusura per
// il riepilogo e ne aggiunge di nuove; il barbiere le vede tutte in sola lettura, senza motivi
// (`chiusure_salone` non glieli manda).
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Casella } from '@/components/casella';
import { ErroreSezione } from '@/components/home/sezione';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiManca,
  erroreChiusura,
  giornoNelFuso,
  testoConteggi,
  testoFestivita,
  testoPeriodo,
  testoSenzaReteChiusure,
  useChiudiFestivita,
  useChiusure,
  useFestivita,
  useRiepilogoChiusura,
  useServiziDelSalone,
  useSoloLettura,
  type Chiusura,
  type Festivita,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { oggiNelSalone } from '@/lib/gestionale/giorni';
import { useRuolo } from '@/lib/ruolo';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { Contenitore } from './elenco-servizi';

export function ElencoChiusure() {
  const fuso = useSalone().data?.fuso ?? null;
  const oggi = fuso ? oggiNelSalone(fuso) : null;
  const lettura = useChiusure(oggi);
  const barbieri = useServiziDelSalone();
  if (lettura.data !== undefined && fuso && oggi && barbieri.data !== undefined) {
    const nomi = new Map(barbieri.data.barbieri.map((b) => [b.id, b.nome]));
    return <Elenco chiusure={lettura.data} nomi={nomi} fuso={fuso} oggi={oggi} />;
  }
  if (lettura.isError || barbieri.isError) {
    return (
      <Contenitore>
        <Intestazione proprietario={false} />
        <ErroreSezione
          onRiprova={() => {
            void lettura.refetch();
            void barbieri.refetch();
          }}
          testID="errore-chiusure"
        />
      </Contenitore>
    );
  }
  return <ElencoSkeleton />;
}

function Intestazione({ proprietario }: { proprietario: boolean }) {
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Titolo livello="m">Chiusure e assenze.</Titolo>
      <Testo colore="testoSecondario">
        {proprietario
          ? 'Nei giorni chiusi non si prenota. Chi aveva un appuntamento riceve l’avviso con il tasto per riprenotare.'
          : 'I giorni in cui il salone è chiuso o un barbiere è assente: lì non si prenota.'}
      </Testo>
    </View>
  );
}

function Elenco({
  chiusure,
  nomi,
  fuso,
  oggi,
}: {
  chiusure: readonly Chiusura[];
  nomi: ReadonlyMap<string, string>;
  fuso: string;
  oggi: string;
}) {
  const ruolo = useRuolo();
  const proprietario = ruolo.stato === 'staff' && ruolo.ruolo.proprietario;
  const soloLettura = useSoloLettura();
  const [mostraPassate, setMostraPassate] = useState(false);
  const adesso = useMinuto(true);
  const { attive, passate } = useMemo(() => {
    const attive = chiusure.filter((c) => c.fine.getTime() > adesso);
    const passate = chiusure.filter((c) => c.fine.getTime() <= adesso).reverse();
    return { attive, passate };
  }, [chiusure, adesso]);
  // Le festività dell'anno dopo: a dicembre, o se quell'anno non ha ancora chiusure del salone.
  const anno = Number(oggi.slice(0, 4)) + 1;
  const proponiFeste =
    proprietario &&
    (oggi.slice(5, 7) === '12' ||
      !chiusure.some(
        (c) => c.barbiereId === null && Number(giornoNelFuso(c.inizio, fuso).slice(0, 4)) >= anno,
      ));

  const riga = (c: Chiusura, conteggi: boolean) => (
    <RigaChiusura
      key={c.id}
      chiusura={c}
      nome={c.barbiereId ? (nomi.get(c.barbiereId) ?? 'Barbiere') : null}
      fuso={fuso}
      proprietario={proprietario}
      conteggi={conteggi}
    />
  );

  return (
    <Contenitore
      piede={
        proprietario ? (
          <Pulsante
            titolo="Aggiungi chiusura o assenza"
            icona="piu"
            onPress={() => router.push('/salone/chiusure/nuova')}
            disattivato={soloLettura}
            testID="aggiungi-chiusura"
          />
        ) : undefined
      }
    >
      <Intestazione proprietario={proprietario} />
      {soloLettura && proprietario ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteChiusure}</AvvisoInLinea>
      ) : null}
      {attive.length === 0 ? (
        <Testo colore="testoSecondario" testID="chiusure-vuoto">
          Nessuna chiusura in programma.
        </Testo>
      ) : (
        <GruppoRighe testID="chiusure-attive">{attive.map((c) => riga(c, true))}</GruppoRighe>
      )}
      {proponiFeste ? <SezioneFestivita anno={anno} fuso={fuso} /> : null}
      {passate.length > 0 ? (
        <View style={{ gap: tema.spazio.s }}>
          <AzioneTesto
            titolo={
              mostraPassate
                ? 'Nascondi le passate'
                : `Passate, ultimi 30 giorni (${passate.length})`
            }
            onPress={() => setMostraPassate((v) => !v)}
            testID="mostra-passate"
          />
          {mostraPassate ? (
            <GruppoRighe testID="chiusure-passate">
              {passate.map((c) => riga(c, false))}
            </GruppoRighe>
          ) : null}
        </View>
      ) : null}
    </Contenitore>
  );
}

/** "Luigi G. assente · 9 clienti avvisati, 2 da chiamare"; per il proprietario anche il motivo. */
function RigaChiusura({
  chiusura,
  nome,
  fuso,
  proprietario,
  conteggi,
}: {
  chiusura: Chiusura;
  nome: string | null;
  fuso: string;
  proprietario: boolean;
  conteggi: boolean;
}) {
  // Il riepilogo lo legge solo il proprietario, e solo per le chiusure in corso o prossime.
  const riepilogo = useRiepilogoChiusura(proprietario && conteggi ? chiusura.id : null);
  const parti = [chiManca(nome)];
  if (proprietario && chiusura.motivo) parti.push(chiusura.motivo);
  if (riepilogo.data) parti.push(testoConteggi(riepilogo.data.conteggi));
  return (
    <RigaDiElenco
      titolo={testoPeriodo(chiusura.inizio, chiusura.fine, fuso)}
      sottotitolo={parti.join(' · ')}
      onPress={
        proprietario
          ? () => router.push({ pathname: '/salone/chiusure/[id]', params: { id: chiusura.id } })
          : undefined
      }
      testID={`chiusura-${chiusura.id}`}
    />
  );
}

/** "Festività del 2027": già spuntate; si tolgono quelle in cui si lavora e si chiude in blocco. */
function SezioneFestivita({ anno, fuso }: { anno: number; fuso: string }) {
  const lettura = useFestivita(anno);
  const chiudi = useChiudiFestivita();
  const soloLettura = useSoloLettura();
  const [tolte, setTolte] = useState<ReadonlySet<string>>(new Set());
  const [conferma, setConferma] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const feste: readonly Festivita[] = lettura.data ?? [];
  if (lettura.isError || (lettura.data !== undefined && feste.length === 0)) return null;
  const scelte = feste.filter((f) => !tolte.has(f.giorno));

  async function chiudiScelte() {
    if (chiudi.isPending) return;
    setAvviso(null);
    try {
      await chiudi.mutateAsync({ giorni: scelte.map((f) => f.giorno), fuso });
      setConferma(false);
      setTolte(new Set());
    } catch (errore) {
      setConferma(false);
      const chiuse = (errore as { chiuse?: number }).chiuse ?? 0;
      const e = erroreChiusura(errore);
      setAvviso(
        `${chiuse > 0 ? `Chiuse ${chiuse} festività su ${scelte.length}. ` : ''}${e.azione === 'periodo' ? e.testo : `${e.titolo}. ${e.testo}`}`,
      );
    }
  }

  return (
    <View style={{ gap: tema.spazio.s }} testID="festivita">
      <View style={{ gap: tema.spazio.xxs }}>
        <Etichetta>{`Festività del ${anno}`}</Etichetta>
        <Testo stile="secondario">
          Togli quelle in cui lavori, poi chiudi il salone nelle altre.
        </Testo>
      </View>
      {lettura.data === undefined ? (
        <GruppoSkeleton etichetta="Caricamento delle festività">
          <Skeleton altezza={tema.misura.campo} raggio="riga" />
          <Skeleton altezza={tema.misura.campo} raggio="riga" />
        </GruppoSkeleton>
      ) : (
        <View style={{ gap: tema.spazio.xxs }}>
          {feste.map((f) => (
            <Casella
              key={f.giorno}
              etichetta={testoFestivita(f)}
              selezionata={!tolte.has(f.giorno)}
              onCambia={(scelta) =>
                setTolte((t) => {
                  const nuove = new Set(t);
                  if (scelta) nuove.delete(f.giorno);
                  else nuove.add(f.giorno);
                  return nuove;
                })
              }
              disattivata={chiudi.isPending}
              testID={`festa-${f.giorno}`}
            />
          ))}
          {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
          <Pulsante
            titolo={`Chiudi il salone in ${scelte.length} ${scelte.length === 1 ? 'giorno' : 'giorni'} di festa`}
            variante="secondario"
            onPress={() => setConferma(true)}
            disattivato={scelte.length === 0 || soloLettura}
            testID="chiudi-festivita"
          />
        </View>
      )}
      <PannelloDalBasso
        visibile={conferma}
        onChiudi={() => setConferma(false)}
        chiudibile={!chiudi.isPending}
        titolo={`Chiudi ${scelte.length} ${scelte.length === 1 ? 'giorno' : 'giorni'} di festa?`}
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            In quei giorni non si prenota. Se qualcuno ha già prenotato, riceve l’avviso con il
            tasto per riprenotare.
          </Testo>
          <Pulsante
            titolo="Chiudi i giorni di festa"
            onPress={() => void chiudiScelte()}
            inCaricamento={chiudi.isPending}
            testID="conferma-festivita"
          />
          <Pulsante
            titolo="Annulla"
            variante="secondario"
            onPress={() => setConferma(false)}
            disattivato={chiudi.isPending}
          />
        </View>
      </PannelloDalBasso>
    </View>
  );
}

function ElencoSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento delle chiusure">
        <View style={{ gap: tema.spazio.m }} testID="attesa-chiusure">
          <Skeleton larghezza="70%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton
              key={i}
              altezza={tema.misura.pulsanteSecondario + tema.spazio.m}
              raggio="riga"
            />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

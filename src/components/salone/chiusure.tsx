// Chiusure e assenze (specifica della tappa 3, schermate 38, 41, 42): l'elenco (in corso e
// prossime, le passate in una sezione chiusa sotto), le festività proposte per l'anno dopo e la
// sezione dentro "Orari". Il proprietario vede il motivo e i conteggi degli avvisi e apre il
// riepilogo; il barbiere vede chi manca e quando, in sola lettura, senza motivi (F1-07, 0047).
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Casella } from '@/components/casella';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiusuraFinita,
  dividiChiusure,
  erroreDelSalone,
  festivitaDaProporre,
  giorniLettiIndietro,
  testoPeriodoChiusura,
  testoRigaChiusura,
  useChiudiFestivita,
  useChiusure,
  useFestivita,
  useOrariDelSalone,
  useProssimeChiusure,
  useSoloLettura,
  type Chi,
  type Chiusura,
  type Festivita,
  type OrariDelSalone,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { nessunRuolo, useRuolo, type Ruolo } from '@/lib/ruolo';
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { nomeMese, siglaGiorno, type Giorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

/** Il ruolo dentro il gestionale (la schermata sta dentro la guardia dello staff). */
function useRuoloStaff(): Ruolo {
  const stato = useRuolo();
  return stato.stato === 'staff' ? stato.ruolo : nessunRuolo;
}

// ---------------------------------------------------------------------------------------------
// Una riga

/** Il nome del barbiere di una chiusura; un barbiere disattivato non è tra quelli letti. */
function nomeDi(dati: OrariDelSalone, id: string | null): string | null {
  if (id === null) return null;
  return dati.barbieri.find((b) => b.id === id)?.nome ?? 'Un barbiere non attivo';
}

export function RigaChiusura({
  chiusura,
  dati,
  adesso,
  proprietario,
  ultima,
}: {
  chiusura: Chiusura;
  dati: OrariDelSalone;
  adesso: Date;
  proprietario: boolean;
  ultima: boolean;
}) {
  const fuso = dati.fuso ?? 'Europe/Rome';
  const quando = testoPeriodoChiusura(chiusura.inizio, chiusura.fine, fuso, dati.oggi);
  const inCorso =
    chiusura.inizio.getTime() <= adesso.getTime() && !chiusuraFinita(chiusura.fine, adesso);
  const chi = testoRigaChiusura(chiusura, nomeDi(dati, chiusura.barbiereId));
  const daChiamare = (chiusura.conteggi?.daChiamare ?? 0) > 0;
  const nome = [quando, inCorso ? 'in corso' : null, chi].filter(Boolean).join(', ');
  const contenuto = (
    <>
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga">{quando}</Testo>
        <Testo stile="secondario" colore={daChiamare ? 'oro' : undefined}>
          {inCorso ? `In corso · ${chi}` : chi}
        </Testo>
      </View>
      {proprietario ? <Icona nome="avanti" colore="testoSecondario" decorativa /> : null}
    </>
  );
  const stile = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: tema.spazio.s,
    paddingVertical: tema.spazio.s,
    minHeight: tema.misura.areaToccabileMinima,
    borderBottomWidth: ultima ? 0 : 1,
    borderBottomColor: tema.colori.bordo,
  };
  return proprietario ? (
    <Pressable
      testID={`chiusura-${chiusura.id}`}
      onPress={() =>
        router.push({ pathname: '/salone/chiusure/[id]', params: { id: chiusura.id } })
      }
      accessibilityRole="button"
      accessibilityLabel={nome}
      accessibilityHint="Apre chi è stato avvisato"
      style={({ pressed }) => [stile, pressed && { opacity: tema.opacita.premuto }]}
    >
      {contenuto}
    </Pressable>
  ) : (
    <View testID={`chiusura-${chiusura.id}`} accessible accessibilityLabel={nome} style={stile}>
      {contenuto}
    </View>
  );
}

function Righe({
  chiusure,
  dati,
  adesso,
  proprietario,
  testID,
}: {
  chiusure: readonly Chiusura[];
  dati: OrariDelSalone;
  adesso: Date;
  proprietario: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID}>
      {chiusure.map((c, i) => (
        <RigaChiusura
          key={c.id}
          chiusura={c}
          dati={dati}
          adesso={adesso}
          proprietario={proprietario}
          ultima={i === chiusure.length - 1}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------------------------
// L'elenco (salone/chiusure)

export function ElencoChiusure() {
  const orari = useOrariDelSalone();
  const ruolo = useRuoloStaff();
  const prossime = useProssimeChiusure(orari.data?.oggi ?? null);
  if (orari.data !== undefined && prossime.data !== undefined) {
    return <Elenco dati={orari.data} chiusure={prossime.data} ruolo={ruolo} />;
  }
  if (orari.isError || prossime.isError) {
    return (
      <Contenitore>
        <Intestazione />
        <ErroreSezione
          onRiprova={() => {
            if (orari.isError) void orari.refetch();
            else void prossime.refetch();
          }}
          testID="errore-chiusure"
        />
      </Contenitore>
    );
  }
  return <ChiusureSkeleton />;
}

function Elenco({
  dati,
  chiusure,
  ruolo,
}: {
  dati: OrariDelSalone;
  chiusure: readonly Chiusura[];
  ruolo: Ruolo;
}) {
  const proprietario = ruolo.proprietario;
  const adesso = new Date(useMinuto(true));
  // Il barbiere vede tutte le chiusure (chi manca e quando), come nell'agenda.
  const { prossime } = dividiChiusure(chiusure, adesso);
  const fuso = dati.fuso ?? 'Europe/Rome';
  const anno = proprietario && dati.oggi ? festivitaDaProporre(dati.oggi, chiusure, fuso) : null;
  return (
    <Contenitore
      piede={
        proprietario ? (
          <Pulsante
            titolo="Aggiungi chiusura o assenza"
            icona="piu"
            onPress={() => router.push('/salone/chiusure/nuova')}
            testID="aggiungi-chiusura"
          />
        ) : undefined
      }
    >
      <Intestazione />
      <Testo colore="testoSecondario" testID="chiusure-spiegazione">
        {proprietario
          ? 'Un giorno chiuso o un barbiere assente: chi aveva prenotato riceve l’avviso con il tasto per riprenotare.'
          : 'Le decide il proprietario. Qui vedi quando il salone è chiuso e chi è assente.'}
      </Testo>
      <Sezione titolo="In corso e prossime">
        {prossime.length === 0 ? (
          <Testo stile="secondario" testID="chiusure-vuote">
            Nessuna chiusura in programma.
          </Testo>
        ) : (
          <Righe
            chiusure={prossime}
            dati={dati}
            adesso={adesso}
            proprietario={proprietario}
            testID="chiusure-prossime"
          />
        )}
      </Sezione>
      {anno !== null ? <ProposteFestivita anno={anno} dati={dati} /> : null}
      <Passate dati={dati} proprietario={proprietario} />
    </Contenitore>
  );
}

/** Le passate: si leggono solo quando si apre la sezione (un anno indietro, poi la pulizia). */
function Passate({ dati, proprietario }: { dati: OrariDelSalone; proprietario: boolean }) {
  const [aperta, setAperta] = useState(false);
  const oggi = dati.oggi;
  const lettura = useChiusure(
    oggi ? { dal: aggiungiGiorni(oggi, -giorniLettiIndietro), al: oggi } : null,
    { abilitata: aperta },
  );
  const adesso = new Date(useMinuto(true));
  const passate = dividiChiusure(lettura.data ?? [], adesso).passate;
  return (
    <Sezione
      titolo="Passate"
      azione={
        <AzioneTesto
          titolo={aperta ? 'Nascondi' : 'Mostra'}
          colore="oro"
          etichetta={aperta ? 'Nascondi le chiusure passate' : 'Mostra le chiusure passate'}
          onPress={() => setAperta((a) => !a)}
          style={{ alignSelf: 'auto' }}
          testID="mostra-passate"
        />
      }
    >
      {!aperta ? null : lettura.data !== undefined ? (
        passate.length === 0 ? (
          <Testo stile="secondario" testID="passate-vuote">
            Nessuna chiusura nell’ultimo anno.
          </Testo>
        ) : (
          <Righe
            chiusure={passate}
            dati={dati}
            adesso={adesso}
            proprietario={proprietario}
            testID="chiusure-passate"
          />
        )
      ) : lettura.isError ? (
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-passate" />
      ) : (
        <GruppoSkeleton etichetta="Caricamento delle chiusure passate">
          <View style={{ gap: tema.spazio.s }} testID="attesa-passate">
            {Array.from({ length: 2 }, (_, i) => (
              <Skeleton key={i} altezza={tema.spazio.xl} raggio="riga" />
            ))}
          </View>
        </GruppoSkeleton>
      )}
    </Sezione>
  );
}

// ---------------------------------------------------------------------------------------------
// Festività dell'anno dopo (OR-03)

function testoFesta(f: Festivita): string {
  const [anno, mese, giorno] = f.giorno.split('-').map(Number);
  const settimana = new Date(Date.UTC(anno ?? 0, (mese ?? 1) - 1, giorno ?? 1)).getUTCDay();
  const g = (settimana === 0 ? 7 : settimana) as Giorno;
  return `${siglaGiorno(g)} ${giorno} ${nomeMese(mese ?? 0)} · ${f.nome}`;
}

function ProposteFestivita({ anno, dati }: { anno: number; dati: OrariDelSalone }) {
  const lettura = useFestivita(anno);
  const chiusura = useChiudiFestivita();
  const soloLettura = useSoloLettura();
  // Le feste tolte (il proprietario lavora quel giorno); di partenza tutte spuntate.
  const [tolte, setTolte] = useState<ReadonlySet<string>>(() => new Set());
  const [avviso, setAvviso] = useState<{ tipo: 'errore' | 'successo'; testo: string } | null>(null);
  const feste = lettura.data ?? [];
  if (lettura.isError || (lettura.data !== undefined && feste.length === 0)) {
    // Già chiuse tutte (o proposta non letta): la sezione non serve. Il messaggio di fatto resta.
    return avviso?.tipo === 'successo' ? (
      <AvvisoInLinea tipo="informazione">{avviso.testo}</AvvisoInLinea>
    ) : null;
  }
  if (lettura.data === undefined) return null;
  const scelte = feste.filter((f) => !tolte.has(f.giorno));
  const fuso = dati.fuso;

  async function chiudi() {
    if (chiusura.isPending || scelte.length === 0 || !fuso) return;
    setAvviso(null);
    try {
      const n = await chiusura.mutateAsync({ feste: scelte, fuso });
      setAvviso({
        tipo: 'successo',
        testo: n === 1 ? 'Fatto: 1 giorno di festa chiuso.' : `Fatto: ${n} giorni di festa chiusi.`,
      });
    } catch (errore) {
      const chiuse = (errore as { chiuse?: number }).chiuse ?? 0;
      const e = erroreDelSalone(errore);
      const fatte = chiuse > 0 ? ` Ne abbiamo chiusi ${chiuse}: riprova per gli altri.` : '';
      setAvviso({
        tipo: 'errore',
        testo:
          e.azione === 'rete'
            ? `Senza rete non si chiude.${fatte}`
            : `${e.titolo}. ${e.testo}${fatte}`,
      });
    }
  }

  return (
    <Sezione titolo={`Festività del ${anno}`}>
      <Testo stile="secondario" testID="festivita-spiegazione">
        Le chiudiamo per tutto il salone. Togli quelle in cui lavori. Se qualcuno ha già prenotato
        in quei giorni, riceve l’avviso.
      </Testo>
      <View testID="festivita">
        {feste.map((f) => (
          <Casella
            key={f.giorno}
            etichetta={testoFesta(f)}
            selezionata={!tolte.has(f.giorno)}
            disattivata={chiusura.isPending}
            onCambia={(si) =>
              setTolte((prima) => {
                const nuove = new Set(prima);
                if (si) nuove.delete(f.giorno);
                else nuove.add(f.giorno);
                return nuove;
              })
            }
            testID={`festa-${f.giorno}`}
          />
        ))}
      </View>
      {avviso ? (
        <AvvisoInLinea tipo={avviso.tipo === 'errore' ? 'errore' : 'informazione'}>
          {avviso.testo}
        </AvvisoInLinea>
      ) : soloLettura && !chiusura.isPending ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete non si chiude: si può solo guardare.
        </AvvisoInLinea>
      ) : null}
      <Pulsante
        titolo={
          scelte.length === 1
            ? 'Chiudi 1 giorno di festa'
            : `Chiudi ${scelte.length} giorni di festa`
        }
        variante="secondario"
        inCaricamento={chiusura.isPending}
        disattivato={soloLettura || scelte.length === 0}
        onPress={() => void chiudi()}
        testID="chiudi-festivita"
      />
    </Sezione>
  );
}

// ---------------------------------------------------------------------------------------------
// La sezione dentro "Orari" (schermata 38)

/** Quante chiusure mostra la sezione negli orari; le altre sono nell'elenco. */
export const chiusureNegliOrari = 3;

/**
 * Le prossime chiusure di chi è scelto nelle pillole (per un barbiere anche quelle del salone),
 * con "Tutte" verso l'elenco e, per il proprietario, "Aggiungi" con chi già scelto.
 */
export function ChiusureNegliOrari({
  dati,
  chi,
  ruolo,
}: {
  dati: OrariDelSalone;
  chi: Chi;
  ruolo: Ruolo;
}) {
  const lettura = useProssimeChiusure(dati.oggi);
  const adesso = new Date(useMinuto(true));
  let contenuto: ReactNode;
  if (lettura.data !== undefined) {
    const mie = dividiChiusure(lettura.data, adesso).prossime.filter(
      (c) => chi === null || c.barbiereId === null || c.barbiereId === chi,
    );
    contenuto =
      mie.length === 0 ? (
        <Testo stile="secondario" testID="chiusure-orari-vuote">
          {chi === null ? 'Nessuna chiusura in programma.' : 'Nessuna assenza in programma.'}
        </Testo>
      ) : (
        <Righe
          chiusure={mie.slice(0, chiusureNegliOrari)}
          dati={dati}
          adesso={adesso}
          proprietario={ruolo.proprietario}
          testID="chiusure-orari"
        />
      );
  } else if (lettura.isError) {
    contenuto = <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-chiusure" />;
  } else {
    contenuto = (
      <GruppoSkeleton etichetta="Caricamento delle chiusure">
        <View style={{ gap: tema.spazio.s }} testID="attesa-chiusure-orari">
          <Skeleton altezza={tema.spazio.xl} raggio="riga" />
        </View>
      </GruppoSkeleton>
    );
  }
  return (
    <Sezione
      titolo="Chiusure e assenze"
      azione={
        ruolo.proprietario ? (
          <AzioneTesto
            titolo="Aggiungi"
            colore="oro"
            etichetta="Aggiungi una chiusura o un’assenza"
            onPress={() =>
              router.push({
                pathname: '/salone/chiusure/nuova',
                params: chi === null ? {} : { barbiere: chi },
              })
            }
            style={{ alignSelf: 'auto' }}
            testID="aggiungi-chiusura-orari"
          />
        ) : null
      }
    >
      {contenuto}
      <AzioneTesto
        titolo="Tutte le chiusure"
        colore="oro"
        etichetta="Apri tutte le chiusure e le assenze"
        onPress={() => router.push('/salone/chiusure')}
        testID="tutte-le-chiusure"
      />
    </Sezione>
  );
}

// ---------------------------------------------------------------------------------------------
// Pezzi comuni

function Intestazione() {
  return (
    <View style={{ gap: tema.spazio.xxs }}>
      <Etichetta>Salone</Etichetta>
      <Titolo livello="m">Chiusure.</Titolo>
    </View>
  );
}

export function Sezione({
  titolo,
  azione,
  children,
}: {
  titolo: string;
  azione?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: tema.spazio.xs, marginTop: tema.spazio.s }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          minHeight: azione ? tema.misura.areaToccabileMinima : undefined,
        }}
      >
        {/* Con il testo al massimo il titolo va a capo invece di uscire dallo schermo. */}
        <Etichetta style={{ flexShrink: 1 }}>{titolo}</Etichetta>
        {azione}
      </View>
      {children}
    </View>
  );
}

/** Il menu del gestionale sotto i 900 punti resta visibile: lo spazio in fondo lo tiene libero. */
function Contenitore({ children, piede }: { children: ReactNode; piede?: ReactNode }) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede}>
      {children}
    </SchermataModulo>
  );
}

function ChiusureSkeleton() {
  return (
    <Contenitore>
      <GruppoSkeleton etichetta="Caricamento delle chiusure">
        <View style={{ gap: tema.spazio.m }} testID="attesa-chiusure">
          <Skeleton larghezza="40%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="85%" altezza={tema.spazio.m} />
          {Array.from({ length: 3 }, (_, i) => (
            <View key={i} style={{ gap: tema.spazio.xxs }}>
              <Skeleton larghezza="55%" altezza={tema.spazio.m} />
              <Skeleton larghezza="80%" altezza={tema.spazio.s} />
            </View>
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

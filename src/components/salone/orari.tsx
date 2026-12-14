// "Orari, chiusure e assenze" (schermata 38): le pillole "Salone" e i barbieri, l'orario base giorno
// per giorno e i periodi in corso o futuri. Il proprietario cambia l'orario base ("Cambia"); il
// barbiere guarda e basta (F1-07), solo il salone e il suo. Il proprietario aggiunge e apre i
// periodi. In cima, finché ce n'è uno, gli appuntamenti finiti fuori orario. Le chiusure arrivano
// con la PR 18 del piano della tappa 3.
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo } from '@/components/modulo';
import { Pillola } from '@/components/pillola';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiave,
  erroreDelSalone,
  fuoriOrarioMostrati,
  testoFuoriOrario,
  useFuoriOrario,
  useSoloLettura,
  useTieniFuoriOrario,
  righeSettimana,
  scelteOrari,
  testoDate,
  testoPeriodo,
  useChiusure,
  useOrariDelSalone,
  type Chi,
  type OrariDelSalone,
  type Periodo,
  type Scelta,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { nessunRuolo, useRuolo, type Ruolo } from '@/lib/ruolo';
import { tema } from '@/theme';

export function OrariSalone() {
  const lettura = useOrariDelSalone();
  const stato = useRuolo();
  // La schermata sta dentro la guardia dello staff: il ruolo c'è già.
  const ruolo = stato.stato === 'staff' ? stato.ruolo : nessunRuolo;
  if (lettura.data !== undefined) return <Orari dati={lettura.data} ruolo={ruolo} />;
  return lettura.isError ? (
    <Contenitore>
      <Intestazione />
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-orari" />
    </Contenitore>
  ) : (
    <OrariSkeleton />
  );
}

/** "Salone" all'apertura; il barbiere (che non è proprietario) parte dal suo orario. */
function sceltaIniziale(scelte: readonly Scelta[], ruolo: Ruolo): Chi {
  if (ruolo.proprietario) return null;
  return scelte.find((s) => s.chi !== null && s.chi === ruolo.barbiereId)?.chi ?? null;
}

function Orari({ dati, ruolo }: { dati: OrariDelSalone; ruolo: Ruolo }) {
  const scelte = scelteOrari(dati.barbieri, ruolo);
  const [scelto, setScelto] = useState<Chi>(() => sceltaIniziale(scelte, ruolo));
  // Un barbiere disattivato nel frattempo sparisce dalle pillole: si torna al salone.
  const chi = scelte.some((s) => s.chi === scelto) ? scelto : null;
  const nome = scelte.find((s) => s.chi === chi)?.nome ?? 'Salone';
  const salone = chi === null;
  const periodi = dati.periodi.filter((p) => p.barbiereId === chi);

  return (
    <Contenitore>
      <Intestazione />
      <FuoriOrarioInCima dati={dati} ruolo={ruolo} />
      {scelte.length > 1 ? (
        <PilloleOrari scelte={scelte} scelto={chi} onScegli={setScelto} />
      ) : null}
      <Testo colore="testoSecondario" testID="orari-spiegazione">
        {salone
          ? 'È l’orario che i clienti vedono nell’app e sul sito. Le prenotazioni seguono l’orario di ogni barbiere.'
          : `Le prenotazioni con ${nome} seguono questo orario.`}
      </Testo>

      <Sezione
        titolo="Orario base"
        azione={
          ruolo.proprietario ? (
            <AzioneTesto
              titolo="Cambia"
              colore="oro"
              etichetta={salone ? 'Cambia l’orario del salone' : `Cambia l’orario di ${nome}`}
              onPress={() =>
                router.push({ pathname: '/salone/orari/settimana', params: { chi: chiave(chi) } })
              }
              style={{ alignSelf: 'auto' }}
              testID="cambia-orario"
            />
          ) : null
        }
      >
        <Settimana
          righe={righeSettimana(dati.basi[chiave(chi)] ?? [])}
          chiuso={salone ? 'Chiuso' : 'Riposo'}
          testID="orario-base"
        />
      </Sezione>

      <Sezione
        titolo="Periodi"
        azione={
          ruolo.proprietario ? (
            <AzioneTesto
              titolo="Aggiungi"
              colore="oro"
              etichetta={
                salone ? 'Aggiungi un periodo del salone' : `Aggiungi un periodo di ${nome}`
              }
              onPress={() =>
                router.push({ pathname: '/salone/orari/periodo', params: { chi: chiave(chi) } })
              }
              style={{ alignSelf: 'auto' }}
              testID="aggiungi-periodo"
            />
          ) : null
        }
      >
        {periodi.length === 0 ? (
          <Testo stile="secondario" testID="periodi-vuoti">
            {salone
              ? 'Nessun periodo. Un periodo cambia l’orario per qualche giorno o settimana, per esempio a Natale.'
              : `Nessun periodo per ${nome}.`}
          </Testo>
        ) : (
          <View testID="periodi">
            {periodi.map((p, i) => (
              <RigaPeriodo
                key={p.id}
                periodo={p}
                oggi={dati.oggi}
                chiuso={salone ? 'Chiuso' : 'Riposo'}
                ultima={i === periodi.length - 1}
                onPress={
                  ruolo.proprietario
                    ? () => router.push({ pathname: '/salone/orari/periodo', params: { id: p.id } })
                    : undefined
                }
              />
            ))}
          </View>
        )}
      </Sezione>

      <Sezione
        titolo="Chiusure e assenze"
        azione={
          ruolo.proprietario ? (
            <AzioneTesto
              titolo="Aggiungi"
              colore="oro"
              etichetta={salone ? 'Chiudi il salone' : `Aggiungi un’assenza di ${nome}`}
              onPress={() =>
                router.push({
                  pathname: '/salone/chiusure/nuova',
                  params: { barbiere: chiave(chi) },
                })
              }
              style={{ alignSelf: 'auto' }}
              testID="aggiungi-chiusura-orari"
            />
          ) : null
        }
      >
        <RigaChiusure chi={chi} oggi={dati.oggi} fuso={dati.fuso} />
      </Sezione>
    </Contenitore>
  );
}

/**
 * "Fuori orario", in cima finché ce n'è uno: gli appuntamenti futuri finiti fuori dall'orario del
 * loro barbiere (dopo un cambio di orario o un periodo). Un tocco apre l'agenda di quel giorno e
 * barbiere, dove si spostano o si annullano; "Tieni" li lascia come sono. Il barbiere vede solo i
 * suoi. Mentre legge non mostra niente (è un avviso, non il contenuto della pagina); se non legge,
 * lo dice con "Riprova".
 */
function FuoriOrarioInCima({ dati, ruolo }: { dati: OrariDelSalone; ruolo: Ruolo }) {
  const lettura = useFuoriOrario();
  const tieni = useTieniFuoriOrario();
  const soloLettura = useSoloLettura();
  const [avviso, setAvviso] = useState<string | null>(null);
  // Il tocco su "Tieni" di una riga: le altre restano usabili, la stessa non parte due volte.
  const [inCorso, setInCorso] = useState<string | null>(null);
  if (lettura.isError && lettura.data === undefined) {
    return (
      <Sezione titolo="Fuori orario">
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-fuori-orario" />
      </Sezione>
    );
  }
  const fuso = dati.fuso;
  const righe = (lettura.data?.righe ?? []).filter(
    (r) => ruolo.proprietario || r.barbiereId === ruolo.barbiereId,
  );
  if (!fuso || righe.length === 0) return null;
  const nomi = new Map(dati.barbieri.map((b) => [b.id, b.nome]));

  async function tieniUno(id: string) {
    if (inCorso) return;
    setAvviso(null);
    setInCorso(id);
    try {
      await tieni.mutateAsync(id);
    } catch (errore) {
      const e = erroreDelSalone(errore);
      setAvviso(
        e.azione === 'rete'
          ? 'Senza rete non si può tenere. Riprova quando torna la connessione.'
          : `${e.titolo}. ${e.testo}`,
      );
    } finally {
      setInCorso(null);
    }
  }

  return (
    <Sezione titolo={`Fuori orario · ${righe.length}${lettura.data?.altri ? '+' : ''}`}>
      <Testo stile="secondario" testID="fuori-orario-spiegazione">
        Restano validi. Toccane uno per spostarlo o annullarlo dall’agenda, oppure tienilo com’è.
      </Testo>
      <View testID="fuori-orario">
        {righe.map((r, i) => {
          const { data, ore, giorno } = testoFuoriOrario(r, fuso);
          const chi = nomi.get(r.barbiereId) ?? 'Barbiere non attivo';
          const origine = r.dalSalone ? 'Segnato dal salone' : 'Prenotato dall’app';
          return (
            <View
              key={r.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: tema.spazio.s,
                borderBottomWidth: i < righe.length - 1 ? 1 : 0,
                borderBottomColor: tema.colori.bordo,
              }}
            >
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/agenda', params: { giorno, barbiere: r.barbiereId } })
                }
                accessibilityRole="button"
                accessibilityLabel={`${data}, ${ore}, ${chi}, ${origine}. Apri nell’agenda`}
                testID={`fuori-orario-${r.id}`}
                style={({ pressed }) => ({
                  flex: 1,
                  gap: tema.spazio.xxs,
                  paddingVertical: tema.spazio.s,
                  opacity: pressed ? tema.opacita.premuto : 1,
                })}
              >
                <Testo stile="riga">{data}</Testo>
                <Testo stile="secondario" cifreFisse>{`${ore} · ${chi} · ${origine}`}</Testo>
              </Pressable>
              <Pillola
                titolo="Tieni"
                variante="contorno"
                etichetta={`Tieni l’appuntamento di ${data}, ${ore}`}
                inCaricamento={inCorso === r.id}
                disattivata={soloLettura || (inCorso !== null && inCorso !== r.id)}
                onPress={() => void tieniUno(r.id)}
                testID={`tieni-${r.id}`}
              />
            </View>
          );
        })}
      </View>
      {lettura.data?.altri ? (
        <Testo stile="secondario">
          Ne mostriamo i primi {fuoriOrarioMostrati}: sistemati questi, arrivano gli altri.
        </Testo>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
    </Sezione>
  );
}

function Intestazione() {
  return (
    <View style={{ gap: tema.spazio.xxs }}>
      <Etichetta>Salone</Etichetta>
      <Titolo livello="m">Orari.</Titolo>
    </View>
  );
}

function PilloleOrari({
  scelte,
  scelto,
  onScegli,
}: {
  scelte: readonly Scelta[];
  scelto: Chi;
  onScegli: (chi: Chi) => void;
}) {
  const margine = tema.spazio.margineSchermata;
  return (
    <GruppoScelte nome="Di chi è l’orario">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -margine }}
        contentContainerStyle={{ paddingHorizontal: margine, gap: tema.spazio.xs }}
      >
        {scelte.map((s) => (
          <Pillola
            key={chiave(s.chi)}
            testID={`orari-${chiave(s.chi)}`}
            titolo={s.nome}
            selezionata={s.chi === scelto}
            onPress={() => onScegli(s.chi)}
          />
        ))}
      </ScrollView>
    </GruppoScelte>
  );
}

/**
 * La porta verso "Chiusure e assenze": la prossima di chi è scelto (le sue e quelle del salone) e
 * quante sono in programma. Il conto è un aiuto: se la lettura non va, la riga apre l'elenco lo stesso.
 */
function RigaChiusure({ chi, oggi, fuso }: { chi: Chi; oggi: string | null; fuso: string | null }) {
  const lettura = useChiusure(oggi);
  const adesso = useMinuto(true);
  const prossime = (lettura.data ?? []).filter(
    (c) => c.fine.getTime() > adesso && (c.barbiereId === null || c.barbiereId === chi),
  );
  const prima = prossime[0];
  const sottotitolo =
    lettura.data === undefined || !fuso
      ? undefined
      : prima
        ? `${prossime.length === 1 ? 'Una in programma' : `${prossime.length} in programma`}: ${testoPeriodo(prima.inizio, prima.fine, fuso)}`
        : 'Nessuna in programma';
  return (
    <GruppoRighe testID="orari-chiusure">
      <RigaDiElenco
        titolo="Vedi chiusure e assenze"
        sottotitolo={sottotitolo}
        onPress={() => router.push('/salone/chiusure')}
        separatore={false}
        testID="apri-chiusure"
      />
    </GruppoRighe>
  );
}

function Sezione({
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
          // Con "Cambia" la riga è alta quanto l'area da toccare; senza, quanto la scritta.
          minHeight: azione ? tema.misura.areaToccabileMinima : undefined,
        }}
      >
        <Etichetta>{titolo}</Etichetta>
        {azione}
      </View>
      {children}
    </View>
  );
}

/**
 * I giorni a sinistra, l'orario a destra ("Martedì – venerdì   9:00 – 13:00 · 15:00 – 19:30").
 * Con il testo grande o lo schermo stretto l'orario va a capo sotto i giorni.
 */
function Settimana({
  righe,
  chiuso,
  testID,
}: {
  righe: ReturnType<typeof righeSettimana>;
  chiuso: string;
  testID?: string;
}) {
  return (
    <View testID={testID}>
      {righe.map((r, i) => (
        <View
          key={r.giorni}
          accessible
          accessibilityLabel={`${r.giorni}: ${r.orario ?? chiuso.toLowerCase()}`}
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            columnGap: tema.spazio.m,
            rowGap: tema.spazio.xxs,
            paddingVertical: tema.spazio.s,
            borderBottomWidth: i < righe.length - 1 ? 1 : 0,
            borderBottomColor: tema.colori.bordo,
          }}
        >
          <Testo stile="riga" colore={r.orario ? undefined : 'testoSecondario'}>
            {r.giorni}
          </Testo>
          <Testo
            stile={r.orario ? 'riga' : 'corpo'}
            colore={r.orario ? undefined : 'testoSecondario'}
            cifreFisse
            style={{ flexShrink: 1, textAlign: 'right', marginLeft: 'auto' }}
          >
            {r.orario ?? chiuso}
          </Testo>
        </View>
      ))}
    </View>
  );
}

function RigaPeriodo({
  periodo,
  oggi,
  chiuso,
  ultima,
  onPress,
}: {
  periodo: Periodo;
  oggi: string | null;
  chiuso: string;
  ultima: boolean;
  /** Il proprietario lo apre per cambiarlo; il barbiere lo guarda e basta. */
  onPress?: () => void;
}) {
  const inCorso = oggi !== null && periodo.dal <= oggi;
  const date = testoDate(periodo.dal, periodo.al, oggi);
  const righe = righeSettimana(periodo.fasce);
  const nome = [
    periodo.nome,
    date,
    inCorso ? 'in corso' : null,
    ...righe.map((r) => `${r.giorni}: ${r.orario ?? chiuso.toLowerCase()}`),
  ]
    .filter(Boolean)
    .join(', ');
  const contenuto = (
    <>
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga">{periodo.nome}</Testo>
        <Testo stile="secondario" colore={inCorso ? 'oro' : undefined}>
          {inCorso ? `${date} · in corso` : date}
        </Testo>
        {righe.map((r) => (
          <Testo key={r.giorni} stile="secondario" cifreFisse>
            {`${r.giorni}: ${r.orario ?? chiuso.toLowerCase()}`}
          </Testo>
        ))}
      </View>
      {onPress ? <Icona nome="avanti" colore="testoSecondario" decorativa /> : null}
    </>
  );
  const stile = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: tema.spazio.s,
    paddingVertical: tema.spazio.s,
    borderBottomWidth: ultima ? 0 : 1,
    borderBottomColor: tema.colori.bordo,
  };
  return onPress ? (
    <Pressable
      testID={`periodo-${periodo.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={nome}
      style={({ pressed }) => [stile, pressed && { opacity: tema.opacita.premuto }]}
    >
      {contenuto}
    </Pressable>
  ) : (
    <View testID={`periodo-${periodo.id}`} accessible accessibilityLabel={nome} style={stile}>
      {contenuto}
    </View>
  );
}

/** Il menu del gestionale sotto i 900 punti resta visibile: lo spazio in fondo lo tiene libero. */
function Contenitore({ children }: { children: ReactNode }) {
  return <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()}>{children}</SchermataModulo>;
}

function OrariSkeleton() {
  return (
    <Contenitore>
      <GruppoSkeleton etichetta="Caricamento degli orari">
        <View style={{ gap: tema.spazio.m }} testID="attesa-orari">
          <Skeleton larghezza="40%" altezza={tema.spazio.xl} />
          <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton
                key={i}
                larghezza={tema.misura.areaToccabileMinima * 1.8}
                altezza={tema.misura.areaToccabileMinima}
                raggio="pillola"
              />
            ))}
          </View>
          <Skeleton larghezza="85%" altezza={tema.spazio.m} />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} altezza={tema.spazio.xl} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

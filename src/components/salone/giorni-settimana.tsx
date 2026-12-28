// La settimana tipo nei moduli degli orari (orario base e periodi): i sette giorni in un elenco
// breve, un tocco apre il pannello del giorno con le fasce "Dalle – Alle" al quarto d'ora (due
// fasce = la pausa in mezzo), "Aggiungi una fascia", "Riposo tutto il giorno" e "Copia su altri
// giorni…". Solo i regolatori del giorno aperto: leggero anche sui telefoni economici. Lo stato
// sta in `useSettimanaModulo`; il pannello della conferma degli appuntamenti lasciati fuori è lo
// stesso per tutti i salvataggi degli orari.
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Casella } from '@/components/casella';
import { Icona } from '@/components/icona';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { CampoOra, useLarghezzaRegolatore } from '@/components/regolatore';
import { Testo } from '@/components/testo';
import {
  controllaSettimana,
  fasceDaAggiungere,
  fasceDaInviare,
  giorniSettimana,
  testiErroreGiorno,
  testoFasce,
  testoLasciatiFuori,
  type ErroreGiorno,
  type Fascia,
} from '@/lib/gestionale';
import { nomeGiorno, type Giorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

/** Una fascia nel modulo: `id` tiene ferme le righe quando se ne toglie una in mezzo. */
type FasciaModulo = { id: number; inizio: number; fine: number };
type Settimana = Record<Giorno, FasciaModulo[]>;
type Errori = Partial<Record<Giorno, ErroreGiorno>>;

let ultimoId = 0;
const prossimo = () => (ultimoId += 1);

function settimanaDa(fasce: readonly Fascia[]): Settimana {
  const settimana = Object.fromEntries(giorniSettimana.map((g) => [g, []])) as unknown as Settimana;
  for (const f of fasce)
    settimana[f.giorno].push({ id: prossimo(), inizio: f.inizio, fine: f.fine });
  return settimana;
}

function fasceDa(settimana: Settimana): Fascia[] {
  return giorniSettimana.flatMap((g) =>
    settimana[g].map((f) => ({ giorno: g, inizio: f.inizio, fine: f.fine })),
  );
}

export const testoControllaGiorni = 'Controlla i giorni segnati in rosso.';
export const testoSenzaReteOrari =
  'Senza rete gli orari si possono solo guardare. Salva quando torna la connessione.';

/**
 * Lo stato di una settimana tipo nel modulo. `iniziali`: le fasce lette; `salone`: le fasce del
 * salone, modello per un giorno vuoto quando nella settimana non c'è un giorno acceso.
 * `onCambia` avvisa il modulo (per togliere il suo avviso) a ogni modifica.
 */
export function useSettimanaModulo(
  iniziali: readonly Fascia[],
  salone: readonly Fascia[],
  onCambia: () => void,
) {
  const [settimana, setSettimana] = useState<Settimana>(() => settimanaDa(iniziali));
  // Le fasce di un giorno messo a riposo, per riaverle se gli si aggiunge di nuovo una fascia.
  const spente = useRef<Partial<Settimana>>({});
  const [errori, setErrori] = useState<Errori>({});

  function cambiaGiorno(g: Giorno, fasce: FasciaModulo[]) {
    setSettimana((s) => ({ ...s, [g]: fasce }));
    // L'errore del giorno si ricontrolla mentre si cambia: sparisce appena le fasce vanno bene.
    const errore = controllaSettimana(fasce.map((f) => ({ giorno: g, ...f })))[g];
    setErrori((e) => (e[g] === errore ? e : { ...e, [g]: errore }));
    onCambia();
  }

  /** Il modello di un giorno vuoto: il giorno acceso più vicino prima, o l'orario del salone. */
  function modello(g: Giorno) {
    for (let i = 1; i < 7; i += 1) {
      const prima = (((g - 1 - i + 7) % 7) + 1) as Giorno;
      if (settimana[prima].length > 0) return settimana[prima];
    }
    return salone.filter((f) => f.giorno === g);
  }

  return {
    settimana,
    errori,
    /** Le fasce da salvare. */
    fasce: () => fasceDa(settimana),
    /** Uguale alla lettura: niente da scrivere. */
    invariata: () =>
      JSON.stringify(fasceDaInviare(fasceDa(settimana))) ===
      JSON.stringify(fasceDaInviare(iniziali)),
    /** I controlli del database su tutta la settimana: true se va bene, se no segna i giorni. */
    controlla: () => {
      const trovati = controllaSettimana(fasceDa(settimana));
      setErrori(trovati);
      return Object.keys(trovati).length === 0;
    },
    /** Un errore del server su un giorno. */
    segnaGiorno: (g: Giorno, errore: ErroreGiorno) => setErrori({ [g]: errore }),
    cambiaGiorno,
    aggiungi: (g: Giorno) => {
      const ripresa = settimana[g].length === 0 ? spente.current[g] : undefined;
      const nuove = ripresa?.length ? ripresa : fasceDaAggiungere(settimana[g], modello(g));
      if (!nuove) return;
      cambiaGiorno(g, [...settimana[g], ...nuove.map((f) => ({ ...f, id: prossimo() }))]);
    },
    riposo: (g: Giorno) => {
      spente.current[g] = settimana[g];
      cambiaGiorno(g, []);
    },
    copia: (da: Giorno, su: readonly Giorno[]) => {
      setSettimana((s) => {
        const nuova = { ...s };
        for (const g of su) nuova[g] = s[da].map((f) => ({ ...f, id: prossimo() }));
        return nuova;
      });
      setErrori((e) => {
        const nuovi = { ...e };
        for (const g of su) nuovi[g] = e[da];
        return nuovi;
      });
      for (const g of su) delete spente.current[g];
      onCambia();
    },
  };
}

export type StatoSettimana = ReturnType<typeof useSettimanaModulo>;

type Aperto = { giorno: Giorno; passo: 'fasce' | 'copia' };

/** I sette giorni e il pannello del giorno toccato. `chiuso`: "Chiuso" (salone) o "Riposo". */
export function GiorniSettimana({ stato, chiuso }: { stato: StatoSettimana; chiuso: string }) {
  const [aperto, setAperto] = useState<Aperto | null>(null);
  return (
    <>
      <View testID="giorni">
        {giorniSettimana.map((g, i) => (
          <RigaGiorno
            key={g}
            giorno={g}
            fasce={stato.settimana[g]}
            chiuso={chiuso}
            errore={stato.errori[g]}
            ultimo={i === giorniSettimana.length - 1}
            onPress={() => setAperto({ giorno: g, passo: 'fasce' })}
          />
        ))}
      </View>
      <PannelloDalBasso
        visibile={aperto !== null}
        onChiudi={() => setAperto(null)}
        titolo={
          aperto === null
            ? undefined
            : aperto.passo === 'copia'
              ? `Copia ${nomeGiorno(aperto.giorno).toLowerCase()} su…`
              : nomeGiorno(aperto.giorno)
        }
      >
        {aperto === null ? null : aperto.passo === 'copia' ? (
          <CopiaSu
            da={aperto.giorno}
            fasce={stato.settimana[aperto.giorno]}
            chiuso={chiuso}
            onCopia={(su) => {
              stato.copia(aperto.giorno, su);
              setAperto(null);
            }}
            onIndietro={() => setAperto({ ...aperto, passo: 'fasce' })}
          />
        ) : (
          <FasceDelGiorno
            giorno={aperto.giorno}
            fasce={stato.settimana[aperto.giorno]}
            chiuso={chiuso}
            errore={stato.errori[aperto.giorno]}
            onCambia={(fasce) => stato.cambiaGiorno(aperto.giorno, fasce)}
            onAggiungi={() => stato.aggiungi(aperto.giorno)}
            onRiposo={() => stato.riposo(aperto.giorno)}
            onCopia={() => setAperto({ ...aperto, passo: 'copia' })}
            onFatto={() => setAperto(null)}
          />
        )}
      </PannelloDalBasso>
    </>
  );
}

/** Un giorno nell'elenco: nome, le fasce o "Riposo", l'errore in rosso. Si tocca per cambiarlo. */
function RigaGiorno({
  giorno,
  fasce,
  chiuso,
  errore,
  ultimo,
  onPress,
}: {
  giorno: Giorno;
  fasce: FasciaModulo[];
  chiuso: string;
  errore: ErroreGiorno | undefined;
  ultimo: boolean;
  onPress: () => void;
}) {
  const nome = nomeGiorno(giorno);
  const orario = fasce.length > 0 ? testoFasce(fasce.map((f) => ({ giorno, ...f }))) : chiuso;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[nome, orario, errore ? testiErroreGiorno[errore] : null]
        .filter(Boolean)
        .join(', ')}
      testID={`orario-giorno-${giorno}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.s,
        minHeight: tema.misura.areaToccabileMinima,
        paddingVertical: tema.spazio.s,
        borderBottomWidth: ultimo ? 0 : 1,
        borderBottomColor: tema.colori.bordo,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga" colore={errore ? 'pericolo' : undefined}>
          {nome}
        </Testo>
        <Testo stile="secondario" cifreFisse>
          {orario}
        </Testo>
        {errore ? (
          <Testo stile="secondario" colore="pericolo">
            {testiErroreGiorno[errore]}
          </Testo>
        ) : null}
      </View>
      <Icona nome="avanti" colore="testoSecondario" decorativa />
    </Pressable>
  );
}

/** Il pannello di un giorno: le fasce "Dalle – Alle", aggiungi, togli, riposo, copia. */
function FasceDelGiorno({
  giorno,
  fasce,
  chiuso,
  errore,
  onCambia,
  onAggiungi,
  onRiposo,
  onCopia,
  onFatto,
}: {
  giorno: Giorno;
  fasce: FasciaModulo[];
  chiuso: string;
  errore: ErroreGiorno | undefined;
  onCambia: (fasce: FasciaModulo[]) => void;
  onAggiungi: () => void;
  onRiposo: () => void;
  onCopia: () => void;
  onFatto: () => void;
}) {
  const nome = nomeGiorno(giorno).toLowerCase();
  const larghezzaOra = useLarghezzaRegolatore();
  const cambia = (id: number, valori: Partial<FasciaModulo>) =>
    onCambia(fasce.map((f) => (f.id === id ? { ...f, ...valori } : f)));
  return (
    <View style={{ gap: tema.spazio.m }} testID="pannello-giorno">
      {fasce.length === 0 ? (
        <Testo colore="testoSecondario">
          {chiuso === 'Chiuso' ? `Il salone è chiuso di ${nome}.` : `Di ${nome} è a riposo.`}
        </Testo>
      ) : null}
      {fasce.map((f, i) => (
        <View key={f.id} style={{ gap: tema.spazio.xs }} testID={`fascia-${i}`}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Testo stile="secondario">{fasce.length > 1 ? `Fascia ${i + 1}` : 'Fascia'}</Testo>
            <Pressable
              onPress={() => onCambia(fasce.filter((x) => x.id !== f.id))}
              accessibilityRole="button"
              accessibilityLabel={`Togli la fascia ${testoFasce([{ giorno, ...f }])}`}
              testID={`fascia-${i}-togli`}
              hitSlop={tema.spazio.xs}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: tema.spazio.xxs,
                minHeight: tema.misura.areaToccabileMinima,
                paddingLeft: tema.spazio.s,
                opacity: pressed ? tema.opacita.premuto : 1,
              })}
            >
              <Icona nome="elimina" colore="testoSecondario" misura="blocco" decorativa />
              <Testo stile="secondario">Togli</Testo>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
              <CampoOra
                etichetta="Dalle"
                valore={f.inizio}
                onCambia={(inizio) => cambia(f.id, { inizio })}
                massimo={Math.max(0, f.fine - 15)}
                testID={`fascia-${i}-inizio`}
              />
            </View>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
              <CampoOra
                etichetta="Alle"
                valore={f.fine}
                onCambia={(fine) => cambia(f.id, { fine })}
                minimo={Math.min(1440, f.inizio + 15)}
                testID={`fascia-${i}-fine`}
              />
            </View>
          </View>
        </View>
      ))}
      {errore ? <AvvisoInLinea tipo="errore">{testiErroreGiorno[errore]}</AvvisoInLinea> : null}
      <View style={{ gap: tema.spazio.xs }}>
        {fasceDaAggiungere(fasce) ? (
          <Pulsante
            titolo="Aggiungi una fascia"
            variante="secondario"
            icona="piu"
            onPress={onAggiungi}
            testID="aggiungi-fascia"
          />
        ) : null}
        {fasce.length > 0 ? (
          <Pulsante
            titolo={chiuso === 'Chiuso' ? 'Chiuso tutto il giorno' : 'Riposo tutto il giorno'}
            variante="secondario"
            onPress={onRiposo}
            testID="riposo"
          />
        ) : null}
        <Pulsante
          titolo="Copia su altri giorni…"
          variante="secondario"
          onPress={onCopia}
          testID="copia-su"
        />
      </View>
      <Pulsante titolo="Fatto" onPress={onFatto} testID="fatto" />
    </View>
  );
}

function CopiaSu({
  da,
  fasce,
  chiuso,
  onCopia,
  onIndietro,
}: {
  da: Giorno;
  fasce: FasciaModulo[];
  chiuso: string;
  onCopia: (su: Giorno[]) => void;
  onIndietro: () => void;
}) {
  const [scelti, setScelti] = useState<Giorno[]>([]);
  const altri = giorniSettimana.filter((g) => g !== da);
  return (
    <View style={{ gap: tema.spazio.s }} testID="pannello-copia">
      <Testo colore="testoSecondario" cifreFisse>
        {fasce.length > 0 ? testoFasce(fasce.map((f) => ({ giorno: da, ...f }))) : chiuso}
      </Testo>
      <View>
        {altri.map((g) => (
          <Casella
            key={g}
            etichetta={nomeGiorno(g)}
            selezionata={scelti.includes(g)}
            onCambia={(si) => setScelti((s) => (si ? [...s, g] : s.filter((x) => x !== g)))}
            testID={`copia-su-${g}`}
          />
        ))}
      </View>
      <Pulsante
        titolo={
          scelti.length === 1
            ? 'Copia su 1 giorno'
            : scelti.length > 1
              ? `Copia su ${scelti.length} giorni`
              : 'Scegli i giorni'
        }
        disattivato={scelti.length === 0}
        onPress={() => onCopia(scelti)}
        testID="conferma-copia"
      />
      <Pulsante titolo="Indietro" variante="secondario" onPress={onIndietro} />
    </View>
  );
}

export function PannelloConferma({
  quanti,
  inCorso,
  onConferma,
  onChiudi,
}: {
  quanti: number | null;
  inCorso: boolean;
  onConferma: () => void;
  onChiudi: () => void;
}) {
  // Mentre si chiude tiene il numero di prima: niente titolo vuoto durante l'animazione.
  const [ultimo, setUltimo] = useState(quanti);
  if (quanti !== null && quanti !== ultimo) setUltimo(quanti);
  const mostrato = quanti ?? ultimo ?? 1;
  return (
    <PannelloDalBasso
      visibile={quanti !== null}
      onChiudi={onChiudi}
      chiudibile={!inCorso}
      titolo={testoLasciatiFuori(mostrato)}
    >
      <ContenutoLasciatiFuori
        quanti={mostrato}
        inCorso={inCorso}
        onConferma={onConferma}
        onChiudi={onChiudi}
      />
    </PannelloDalBasso>
  );
}

/**
 * Il contenuto della conferma "N appuntamenti restano fuori", anche dentro un pannello già aperto
 * (eliminare un periodo): due pannelli che si scambiano nello stesso istante su iPhone non si
 * aprono, quindi chi ne ha già uno ne cambia il contenuto.
 */
export function ContenutoLasciatiFuori({
  quanti,
  inCorso,
  titoloConferma = 'Salva lo stesso',
  onConferma,
  onChiudi,
}: {
  quanti: number;
  inCorso: boolean;
  titoloConferma?: string;
  onConferma: () => void;
  onChiudi: () => void;
}) {
  return (
    <View style={{ gap: tema.spazio.m }} testID="pannello-lascia-fuori">
      <Testo colore="testoSecondario">
        {quanti === 1
          ? 'Resta valido e il cliente non riceve messaggi. Lo trovi in cima agli orari, per spostarlo, annullarlo o tenerlo.'
          : 'Restano validi e i clienti non ricevono messaggi. Li trovi in cima agli orari, per spostarli, annullarli o tenerli.'}
      </Testo>
      <Pulsante
        titolo={titoloConferma}
        inCaricamento={inCorso}
        onPress={onConferma}
        testID="conferma-orario"
      />
      <Pulsante
        titolo="Torna all’orario"
        variante="secondario"
        disattivato={inCorso}
        onPress={onChiudi}
        testID="annulla-conferma"
      />
    </View>
  );
}

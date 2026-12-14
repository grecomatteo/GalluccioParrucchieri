// Cambia l'orario base (dalla schermata 38, "Cambia"): la settimana tipo del salone o di un
// barbiere: i sette giorni in un elenco breve; un tocco apre il pannello del giorno con le fasce
// "Dalle – Alle" al quarto d'ora (due fasce = la pausa in mezzo), "Aggiungi una fascia", "Riposo
// tutto il giorno" e "Copia su altri giorni…". Solo i regolatori del giorno aperto: leggero
// anche sui telefoni economici. Si salva tutta la settimana insieme (`salva_orario`, una
// transazione); se il nuovo orario lascia fuori degli appuntamenti il server lo dice e si chiede
// conferma. Solo il proprietario; senza rete si guarda e basta.
import { router, useNavigation } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Casella } from '@/components/casella';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { CampoOra, useLarghezzaRegolatore } from '@/components/regolatore';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiave,
  controllaSettimana,
  erroreOrario,
  fasceDaAggiungere,
  fasceDaInviare,
  giorniSettimana,
  testiErroreGiorno,
  testoFasce,
  testoLasciatiFuori,
  useOrariDelSalone,
  useSalvaOrario,
  useSoloLettura,
  type Chi,
  type ErroreGiorno,
  type Fascia,
  type OrariDelSalone,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { nomeGiorno, type Giorno } from '@/lib/salone/fuso';
import { tema } from '@/theme';

export const testoSenzaReteOrari =
  'Senza rete gli orari si possono solo guardare. Salva quando torna la connessione.';

/** Una fascia nel modulo: `id` tiene ferme le righe quando se ne toglie una in mezzo. */
type FasciaModulo = { id: number; inizio: number; fine: number };
type Settimana = Record<Giorno, FasciaModulo[]>;

let ultimoId = 0;
const prossimo = () => (ultimoId += 1);

/** Dall'indirizzo: "salone" o l'id di un barbiere. */
export function ModuloSettimana({ parametro }: { parametro: string | undefined }) {
  const lettura = useOrariDelSalone();
  if (lettura.data !== undefined) {
    const chi: Chi = parametro === 'salone' ? null : (parametro ?? '');
    const nome =
      chi === null ? 'del salone' : lettura.data.barbieri.find((b) => b.id === chi)?.nome;
    if (nome === undefined) return <BarbiereNonTrovato />;
    return (
      <Modulo
        // Un altro barbiere dallo stesso indirizzo: un modulo nuovo, non lo stato del precedente.
        key={chiave(chi)}
        chi={chi}
        // "Luigi G." finisce già con il punto: il titolo non ne aggiunge un altro.
        titolo={chi === null ? 'Salone.' : nome.endsWith('.') ? nome : `${nome}.`}
        dati={lettura.data}
      />
    );
  }
  return lettura.isError ? (
    <Contenitore>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-orari" />
    </Contenitore>
  ) : (
    <ModuloSkeleton />
  );
}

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

type Pannello =
  | { tipo: 'conferma'; quanti: number }
  | { tipo: 'giorno'; giorno: Giorno; passo: 'fasce' | 'copia' };

function Modulo({ chi, titolo, dati }: { chi: Chi; titolo: string; dati: OrariDelSalone }) {
  const soloLettura = useSoloLettura();
  const salvataggio = useSalvaOrario();
  const navigazione = useNavigation();
  const iniziali = dati.basi[chiave(chi)] ?? [];
  const [settimana, setSettimana] = useState<Settimana>(() => settimanaDa(iniziali));
  // Le fasce di un giorno messo a riposo, per riaverle se gli si aggiunge di nuovo una fascia.
  const spente = useRef<Partial<Settimana>>({});
  const [errori, setErrori] = useState<Partial<Record<Giorno, ErroreGiorno>>>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [pannello, setPannello] = useState<Pannello | null>(null);
  // Il pulsante si blocca da solo, il pannello no: un ref ferma il secondo invio subito. Dopo un
  // salvataggio riuscito la pagina se ne va: un tocco sul pannello che si sta chiudendo non
  // riparte.
  const occupato = useRef(false);
  const salvato = useRef(false);
  const chiuso = chi === null ? 'Chiuso' : 'Riposo';

  function cambiaGiorno(g: Giorno, fasce: FasciaModulo[]) {
    setSettimana((s) => ({ ...s, [g]: fasce }));
    // L'errore del giorno si ricontrolla mentre si cambia: sparisce appena le fasce vanno bene.
    const errore = controllaSettimana(fasce.map((f) => ({ giorno: g, ...f })))[g];
    setErrori((e) => (e[g] === errore ? e : { ...e, [g]: errore }));
    setAvviso(null);
  }

  /** Il modello di un giorno vuoto: il giorno acceso più vicino prima, o l'orario del salone. */
  function modello(g: Giorno) {
    for (let i = 1; i < 7; i += 1) {
      const prima = (((g - 1 - i + 7) % 7) + 1) as Giorno;
      if (settimana[prima].length > 0) return settimana[prima];
    }
    return (dati.basi.salone ?? []).filter((f) => f.giorno === g);
  }

  function aggiungi(g: Giorno) {
    const ripresa = settimana[g].length === 0 ? spente.current[g] : undefined;
    const nuove = ripresa?.length ? ripresa : fasceDaAggiungere(settimana[g], modello(g));
    if (!nuove) return;
    cambiaGiorno(g, [...settimana[g], ...nuove.map((f) => ({ ...f, id: prossimo() }))]);
  }

  function riposo(g: Giorno) {
    spente.current[g] = settimana[g];
    cambiaGiorno(g, []);
  }

  function copia(da: Giorno, su: readonly Giorno[]) {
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
    setAvviso(null);
    setPannello(null);
  }

  function torna() {
    // Si torna agli orari solo se la pagina è ancora quella in vista.
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace('/salone/orari');
  }

  async function salva(conferma: boolean) {
    if (occupato.current || salvato.current) return;
    setAvviso(null);
    const fasce = fasceDa(settimana);
    const trovati = controllaSettimana(fasce);
    if (Object.keys(trovati).length > 0) {
      setErrori(trovati);
      setAvviso('Controlla i giorni segnati in rosso.');
      return;
    }
    // Niente di cambiato: niente da scrivere.
    if (JSON.stringify(fasceDaInviare(fasce)) === JSON.stringify(fasceDaInviare(iniziali))) {
      torna();
      return;
    }
    occupato.current = true;
    try {
      await salvataggio.mutateAsync({ chi, fasce, conferma });
      salvato.current = true;
      setPannello(null);
      torna();
    } catch (errore) {
      const e = erroreOrario(errore);
      if (e.azione === 'conferma') {
        setPannello({ tipo: 'conferma', quanti: e.quanti });
        return;
      }
      setPannello(null);
      if (e.azione === 'giorno') {
        setErrori({ [e.giorno]: e.codice });
        setAvviso('Controlla i giorni segnati in rosso.');
        return;
      }
      setAvviso(e.azione === 'rete' ? e.testo : `${e.titolo}. ${e.testo}`);
    } finally {
      occupato.current = false;
    }
  }

  const aperto = pannello?.tipo === 'giorno' ? pannello : null;
  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Salva"
          onPress={() => void salva(false)}
          inCaricamento={salvataggio.isPending && pannello === null}
          disattivato={soloLettura}
          testID="salva-orario"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>{chi === null ? 'Orario del salone' : 'Orario'}</Etichetta>
        <Titolo livello="m">{titolo}</Titolo>
        <Testo colore="testoSecondario">
          {chi === null
            ? 'È l’orario che i clienti vedono. Tocca un giorno per cambiarlo.'
            : 'Vale subito per le nuove prenotazioni. Tocca un giorno per cambiarlo.'}
        </Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteOrari}</AvvisoInLinea>
      ) : null}

      <View testID="giorni">
        {giorniSettimana.map((g, i) => (
          <RigaGiorno
            key={g}
            giorno={g}
            fasce={settimana[g]}
            chiuso={chiuso}
            errore={errori[g]}
            ultimo={i === giorniSettimana.length - 1}
            onPress={() => setPannello({ tipo: 'giorno', giorno: g, passo: 'fasce' })}
          />
        ))}
      </View>
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      <PannelloDalBasso
        visibile={aperto !== null}
        onChiudi={() => setPannello(null)}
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
            fasce={settimana[aperto.giorno]}
            chiuso={chiuso}
            onCopia={(su) => copia(aperto.giorno, su)}
            onIndietro={() => setPannello({ ...aperto, passo: 'fasce' })}
          />
        ) : (
          <FasceDelGiorno
            giorno={aperto.giorno}
            fasce={settimana[aperto.giorno]}
            chiuso={chiuso}
            errore={errori[aperto.giorno]}
            onCambia={(fasce) => cambiaGiorno(aperto.giorno, fasce)}
            onAggiungi={() => aggiungi(aperto.giorno)}
            onRiposo={() => riposo(aperto.giorno)}
            onCopia={() => setPannello({ ...aperto, passo: 'copia' })}
            onFatto={() => setPannello(null)}
          />
        )}
      </PannelloDalBasso>
      <PannelloConferma
        quanti={pannello?.tipo === 'conferma' ? pannello.quanti : null}
        inCorso={salvataggio.isPending}
        onConferma={() => void salva(true)}
        onChiudi={() => setPannello(null)}
      />
    </Contenitore>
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
            <Testo stile="etichetta">{fasce.length > 1 ? `Fascia ${i + 1}` : 'Fascia'}</Testo>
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

function PannelloConferma({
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
  return (
    <PannelloDalBasso
      visibile={quanti !== null}
      onChiudi={onChiudi}
      chiudibile={!inCorso}
      titolo={quanti === null ? undefined : testoLasciatiFuori(quanti)}
    >
      <View style={{ gap: tema.spazio.m }} testID="pannello-lascia-fuori">
        <Testo colore="testoSecondario">
          {quanti === 1
            ? 'Resta valido e il cliente non riceve messaggi. Nell’agenda lo trovi segnato fuori orario.'
            : 'Restano validi e i clienti non ricevono messaggi. Nell’agenda li trovi segnati fuori orario.'}
        </Testo>
        <Pulsante
          titolo="Salva lo stesso"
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
    </PannelloDalBasso>
  );
}

function BarbiereNonTrovato() {
  return (
    <Contenitore>
      <View style={{ gap: tema.spazio.s }} testID="orario-non-trovato">
        <Titolo livello="m">Barbiere non trovato.</Titolo>
        <Testo colore="testoSecondario">
          Forse non è più attivo. Gli orari dei barbieri attivi sono nella pagina degli orari.
        </Testo>
        <Pulsante
          titolo="Vai agli orari"
          variante="secondario"
          onPress={() => router.replace('/salone/orari')}
        />
      </View>
    </Contenitore>
  );
}

/** Il menu del gestionale sotto i 900 punti resta visibile: il pulsante Salva sta sopra di lui. */
function Contenitore({ children, piede }: { children: ReactNode; piede?: ReactNode }) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede}>
      {children}
    </SchermataModulo>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore>
      <GruppoSkeleton etichetta="Caricamento dell’orario">
        <View style={{ gap: tema.spazio.m }} testID="attesa-orario">
          <Skeleton larghezza="60%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          {Array.from({ length: 4 }, (_, i) => (
            <View key={i} style={{ gap: tema.spazio.xs }}>
              <Skeleton larghezza="40%" altezza={tema.spazio.l} />
              <Skeleton altezza={tema.misura.campo} raggio="controllo" />
            </View>
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

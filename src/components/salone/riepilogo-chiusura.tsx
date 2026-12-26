// Riepilogo di una chiusura (schermata 42): tre numeri (avvisati, hanno riprenotato, da
// chiamare) e l'elenco degli appuntamenti annullati con giorno, ora, nome, servizio e stato; chi è
// da chiamare ha il pulsante per telefonare. Niente "l'ha letto": le ricevute push dicono solo che
// il telefono l'ha ricevuto (specifica). In fondo "Riapri i giorni di Luigi", che cancella
// la chiusura (o la accorcia fino ad adesso se è in corso). Si rilegge ogni minuto. Solo il
// proprietario.
import { router, useNavigation } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { apriCollegamento } from '@/components/home/apri';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Sezione } from '@/components/salone/chiusure';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiusuraFinita,
  collegamentiCliente,
  erroreDelSalone,
  testoPeriodoChiusura,
  useOrariDelSalone,
  useRiapriChiusura,
  useRiepilogoChiusura,
  useSoloLettura,
  type AppuntamentoAnnullato,
  type OrariDelSalone,
  type RiepilogoChiusura,
  type StatoAvviso,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { telefonoLeggibile } from '@/lib/salone/contatti';
import { partiNelFuso, siglaGiorno } from '@/lib/salone/fuso';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';
import type { NomeColore } from '@/theme';
import { useInColonna, useInColonnaAlMassimo } from '@/theme/scala-sito';

export function RiepilogoDellaChiusura({ id }: { id: string }) {
  const orari = useOrariDelSalone();
  const lettura = useRiepilogoChiusura(id);
  if (id === '') return <NonTrovata />;
  if (orari.data !== undefined && lettura.data !== undefined) {
    return lettura.data === null ? (
      <NonTrovata />
    ) : (
      <Riepilogo dati={orari.data} r={lettura.data} />
    );
  }
  if (orari.isError || lettura.isError) {
    return (
      <Contenitore>
        <ErroreSezione
          onRiprova={() => {
            if (orari.isError) void orari.refetch();
            if (lettura.isError) void lettura.refetch();
          }}
          testID="errore-riepilogo"
        />
      </Contenitore>
    );
  }
  return <RiepilogoSkeleton />;
}

const testiStato: Record<StatoAvviso, { testo: string; colore: NomeColore }> = {
  riprenotato: { testo: 'Ha riprenotato', colore: 'oro' },
  avvisato: { testo: 'Avvisato', colore: 'testoSecondario' },
  in_invio: { testo: 'Avviso in partenza', colore: 'testoSecondario' },
  da_chiamare: { testo: 'Da chiamare', colore: 'pericolo' },
  anonimo: { testo: 'Account eliminato', colore: 'testoSecondario' },
};

function Riepilogo({ dati, r }: { dati: OrariDelSalone; r: RiepilogoChiusura }) {
  const fuso = dati.fuso ?? 'Europe/Rome';
  const soloLettura = useSoloLettura();
  const riapertura = useRiapriChiusura();
  const navigazione = useNavigation();
  const [pannello, setPannello] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const occupato = useRef(false);
  const adesso = new Date(useMinuto(true));
  const nome =
    r.barbiereId === null
      ? null
      : (dati.barbieri.find((b) => b.id === r.barbiereId)?.nome ??
        r.appuntamenti[0]?.barbiere ??
        'Il barbiere');
  const periodo = testoPeriodoChiusura(r.inizio, r.fine, fuso, dati.oggi);
  const daRiaprire = !chiusuraFinita(r.fine, adesso);
  const inCorso = daRiaprire && r.inizio.getTime() <= adesso.getTime();
  // Giornate intere (da mezzanotte a mezzanotte) o solo alcune ore: "in quei giorni", "in quelle ore".
  const inizio = partiNelFuso(r.inizio, fuso);
  const fine = partiNelFuso(r.fine, fuso);
  const interi = inizio.ore === 0 && inizio.minuti === 0 && fine.ore === 0 && fine.minuti === 0;
  const quando = interi ? 'In quei giorni' : 'In quelle ore';
  const frase =
    nome === null
      ? `Salone chiuso: ${periodo.charAt(0).toLowerCase()}${periodo.slice(1)}. ${quando} nessuno può prenotare.`
      : `${nome} assente: ${periodo.charAt(0).toLowerCase()}${periodo.slice(1)}. ${quando} non si prenota con ${conPunto(nome)}`;
  // Senza "è tornato": vale per chiunque, come nell'anteprima 42 (v3).
  const titoloRiapri =
    nome === null
      ? inCorso
        ? 'Riapri il salone da adesso'
        : 'Riapri il salone'
      : inCorso
        ? `Riapri i giorni di ${nome} da adesso`
        : `Riapri i giorni di ${nome}`;

  async function riapri() {
    if (occupato.current) return;
    occupato.current = true;
    setAvviso(null);
    try {
      const esito = await riapertura.mutateAsync(r.id);
      setPannello(false);
      if (esito === 'cancellata' && navigazione.isFocused()) {
        if (router.canGoBack()) router.back();
        else router.replace('/salone/chiusure');
      }
    } catch (errore) {
      setPannello(false);
      const e = erroreDelSalone(errore);
      setAvviso(
        e.azione === 'rete'
          ? 'Senza rete non si riapre. Riprova quando torna la connessione.'
          : e.codice === 'non_trovato'
            ? 'Questa chiusura non c’è più: è già stata riaperta.'
            : `${e.titolo}. ${e.testo}`,
      );
    } finally {
      occupato.current = false;
    }
  }

  return (
    <Contenitore
      avviso={avviso}
      piede={
        daRiaprire ? (
          <Pulsante
            titolo={titoloRiapri}
            variante="secondario"
            onPress={() => setPannello(true)}
            disattivato={soloLettura || riapertura.isPending}
            testID="riapri"
          />
        ) : undefined
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>{nome === null ? 'Chiusura' : 'Assenza'}</Etichetta>
        <Titolo livello="m">Avvisati.</Titolo>
        <Testo colore="testoSecondario" testID="riepilogo-frase">
          {frase}
        </Testo>
        {r.motivo.trim() ? (
          <Testo stile="secondario" testID="riepilogo-motivo">
            {`Motivo (lo vedi solo tu): ${r.motivo.trim()}`}
          </Testo>
        ) : null}
        {!daRiaprire ? (
          <Testo stile="secondario" testID="riepilogo-finita">
            È finita: gli orari sono di nuovo prenotabili.
          </Testo>
        ) : null}
      </View>
      {avviso ? (
        <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea>
      ) : daRiaprire && soloLettura && !riapertura.isPending ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete non si riapre: si può solo guardare.
        </AvvisoInLinea>
      ) : null}

      <Numeri r={r} />

      <Sezione titolo="Annullati">
        {r.appuntamenti.length === 0 ? (
          <Testo stile="secondario" testID="riepilogo-vuoto">
            Nessuno: in quei giorni non c’erano appuntamenti.
          </Testo>
        ) : (
          <View testID="riepilogo-appuntamenti">
            {r.appuntamenti.map((a, i) => (
              <RigaAnnullato
                key={a.id}
                a={a}
                fuso={fuso}
                salone={r.barbiereId === null}
                ultima={i === r.appuntamenti.length - 1}
              />
            ))}
          </View>
        )}
        <Testo stile="secondario" testID="riepilogo-nota">
          Da chiamare: chi non ha l’app, chi non ha ricevuto l’avviso e chi dopo 24 ore non ha
          ancora riprenotato.
        </Testo>
      </Sezione>

      <PannelloDalBasso
        visibile={pannello}
        onChiudi={() => setPannello(false)}
        chiudibile={!riapertura.isPending}
        titolo={nome === null ? 'Riaprire il salone?' : `Riaprire i giorni di ${nome}?`}
      >
        <View style={{ gap: tema.spazio.m }} testID="pannello-riapri">
          <Testo colore="testoSecondario">
            {inCorso
              ? 'Da adesso gli orari tornano prenotabili. Gli appuntamenti annullati restano annullati: se serve, segnali di nuovo dall’agenda.'
              : 'Gli orari tornano prenotabili. Gli appuntamenti annullati restano annullati: se serve, segnali di nuovo dall’agenda.'}
          </Testo>
          <Pulsante
            titolo="Sì, riapri"
            inCaricamento={riapertura.isPending}
            onPress={() => void riapri()}
            testID="conferma-riapri"
          />
          <Pulsante
            titolo="No, lascia chiuso"
            variante="secondario"
            disattivato={riapertura.isPending}
            onPress={() => setPannello(false)}
          />
        </View>
      </PannelloDalBasso>
    </Contenitore>
  );
}

/** Il posto per "riprenotato" intero: dai 376 punti ci stanno tre riquadri, sotto l'ultimo va a capo. */
const larghezzaRiquadro = 104;

/**
 * Tre riquadri uno accanto all'altro; con il testo grande uno sotto l'altro, con parole intere.
 * "Da chiamare" ha il bordo rosso finché c'è qualcuno da chiamare (anteprima 42): è l'unico che chiede di fare qualcosa.
 */
function Numeri({ r }: { r: RiepilogoChiusura }) {
  const inColonna = useInColonna();
  const voci = [
    {
      n: r.conteggi.avvisati,
      testo: r.conteggi.avvisati === 1 ? 'avvisato' : 'avvisati',
      id: 'avvisati',
      evidenzia: false,
    },
    {
      n: r.conteggi.riprenotato,
      testo: r.conteggi.riprenotato === 1 ? 'ha riprenotato' : 'hanno riprenotato',
      id: 'riprenotato',
      evidenzia: false,
    },
    {
      n: r.conteggi.daChiamare,
      testo: 'da chiamare',
      id: 'da-chiamare',
      evidenzia: r.conteggi.daChiamare > 0,
    },
  ];
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}
      testID="riepilogo-numeri"
    >
      {voci.map((v) => (
        <View
          key={v.id}
          accessible
          accessibilityLabel={`${v.n} ${v.testo}`}
          testID={`numero-${v.id}`}
          style={{
            flexGrow: 1,
            flexBasis: inColonna ? '100%' : larghezzaRiquadro,
            gap: tema.spazio.xxs,
            padding: tema.spazio.m,
            borderRadius: tema.raggio.card,
            borderWidth: 1,
            borderColor: v.evidenzia ? tema.colori.pericolo : tema.colori.bordo,
            backgroundColor: tema.colori.superficie,
          }}
        >
          <Testo stile="numero" cifreFisse>
            {String(v.n)}
          </Testo>
          <Testo stile="secondario">{v.testo}</Testo>
        </View>
      ))}
    </View>
  );
}

function RigaAnnullato({
  a,
  fuso,
  salone,
  ultima,
}: {
  a: AppuntamentoAnnullato;
  fuso: string;
  salone: boolean;
  ultima: boolean;
}) {
  const inColonna = useInColonnaAlMassimo();
  const p = partiNelFuso(a.inizio, fuso);
  const giorno = `${siglaGiorno(p.giornoSettimana)} ${p.giorno}`;
  const ora = `${p.ore}:${String(p.minuti).padStart(2, '0')}`;
  const stato = testiStato[a.stato];
  const nome = a.nome ?? 'Cliente';
  const dettagli = [a.servizio, salone ? a.barbiere : null, a.conApp ? null : 'senza app']
    .filter(Boolean)
    .join(' · ');
  const daChiamare = a.stato === 'da_chiamare';
  const chiama = daChiamare && a.telefono ? collegamentiCliente(a.telefono) : null;
  // Chi è da chiamare ha il numero sotto il nome (anteprima 42), da leggere o dettare anche senza
  // il tasto (sito sul computer); senza numero lo si dice, invece di lasciare solo "Da chiamare".
  const recapito = daChiamare
    ? a.telefono
      ? telefonoLeggibile(a.telefono)
      : 'Nessun telefono'
    : null;
  return (
    <View
      testID={`annullato-${a.id}`}
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: inColonna ? tema.spazio.xs : tema.spazio.m,
        paddingVertical: tema.spazio.s,
        borderBottomWidth: ultima ? 0 : 1,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      <View
        accessible
        accessibilityLabel={[giorno, ora, nome, dettagli, stato.testo, recapito]
          .filter(Boolean)
          .join(', ')}
        style={{
          ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }),
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'flex-start' : 'center',
          gap: inColonna ? tema.spazio.xxs : tema.spazio.m,
        }}
      >
        <View style={{ minWidth: 48 }}>
          <Testo stile="secondario" cifreFisse>
            {giorno}
          </Testo>
          <Testo stile="riga" cifreFisse>
            {ora}
          </Testo>
        </View>
        <View
          style={{ ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }), gap: tema.spazio.xxs }}
        >
          <Testo stile="riga">{nome}</Testo>
          <Testo stile="secondario">
            {dettagli}
            <Testo stile="secondario" colore={stato.colore}>{` · ${stato.testo}`}</Testo>
          </Testo>
          {recapito ? (
            <Testo stile="secondario" cifreFisse testID={`recapito-${a.id}`}>
              {recapito}
            </Testo>
          ) : null}
        </View>
      </View>
      {chiama ? (
        <Pressable
          onPress={() => apriCollegamento(chiama.chiama)}
          accessibilityRole="button"
          accessibilityLabel={`Chiama ${nome}`}
          testID={`chiama-${a.id}`}
          style={({ pressed }) => ({
            width: tema.misura.areaToccabileMinima,
            height: tema.misura.areaToccabileMinima,
            borderRadius: tema.raggio.pillola,
            borderWidth: 1,
            borderColor: tema.colori.bordoForte,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? tema.opacita.premuto : 1,
          })}
        >
          <Icona nome="telefono" decorativa />
        </Pressable>
      ) : null}
    </View>
  );
}

function NonTrovata() {
  return (
    <Contenitore>
      <View style={{ gap: tema.spazio.s }} testID="chiusura-non-trovata">
        <Titolo livello="m">Chiusura non trovata.</Titolo>
        <Testo colore="testoSecondario">
          Forse è appena stata riaperta, o è finita da più di un anno.
        </Testo>
        <Pulsante
          titolo="Vai alle chiusure"
          variante="secondario"
          onPress={() => router.replace('/salone/chiusure')}
        />
      </View>
    </Contenitore>
  );
}

function Contenitore({
  children,
  piede,
  avviso,
}: {
  children: ReactNode;
  piede?: ReactNode;
  /** L'avviso in cima alla pagina: quando compare ci si torna. */
  avviso?: unknown;
}) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede} inCimaQuando={avviso}>
      {children}
    </SchermataModulo>
  );
}

function RiepilogoSkeleton() {
  return (
    <Contenitore>
      <GruppoSkeleton etichetta="Caricamento del riepilogo">
        <View style={{ gap: tema.spazio.m }} testID="attesa-riepilogo">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
            {Array.from({ length: 3 }, (_, i) => (
              <View key={i} style={{ flex: 1 }}>
                <Skeleton altezza={tema.spazio.xxl * 2} raggio="card" />
              </View>
            ))}
          </View>
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} altezza={tema.spazio.xl} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

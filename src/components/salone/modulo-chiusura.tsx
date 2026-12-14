// Nuova chiusura o assenza (schermata 41): chi manca (un barbiere o tutto il salone), dal giorno al
// giorno, di partenza giornate intere; "Solo alcune ore" per una mezza giornata. Prima di chiudere
// l'anteprima dice quanti appuntamenti saltano (con "Vedi chi sono"), cosa leggono i clienti (il
// testo del postino, mai il motivo), chi riceve l'email domani per il budget del giorno e chi non
// ha l'app. Annulla e avvisa è l'unica strada (T3-02): un tocco su "Chiudi 2 giorni e avvisa 9
// clienti" fa tutto in una transazione (`chiudi_e_annulla`) e apre il riepilogo. Solo il
// proprietario. Parametri: `?barbiere=<id>|salone` e `?dal=` / `?al=` (AAAA-MM-GG).
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Campo } from '@/components/campo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { IntervalloDate } from '@/components/intervallo-date';
import {
  confrontaDate,
  leggiData,
  testoData,
  type DataCalendario,
} from '@/components/mini-calendario/mese';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { CampoOra, useLarghezzaRegolatore } from '@/components/regolatore';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  aiutoMotivo,
  anteprimaMessaggio,
  erroreChiusura,
  giornateIntere,
  giornoEOraRiga,
  giorniToccati,
  lunghezzaMotivo,
  periodoDaChiudere,
  testoCoinvolti,
  testoEmailDomani,
  testoPulsanteChiudi,
  testoSenzaApp,
  testoSenzaReteChiusure,
  useAnteprimaChiusura,
  useChiudi,
  useServiziDelSalone,
  useSoloLettura,
  type RichiestaChiusura,
  type ServiziDelSalone,
} from '@/lib/gestionale';
import { useMinuto } from '@/lib/gestionale/adesso';
import { oggiNelSalone } from '@/lib/gestionale/giorni';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';

import { Contenitore } from './elenco-servizi';

/** Quanto aspetta l'anteprima dopo l'ultimo tocco: i "+" e "−" delle ore non mandano una richiesta a passo. */
export const attesaAnteprima = 300;

/** Le ore di partenza di "Solo alcune ore": il pomeriggio di un giorno di lavoro. */
const orePartenza = { inizio: 15 * 60, fine: 19 * 60 };

export function ModuloChiusura({
  barbiere,
  dal,
  al,
}: {
  barbiere?: string;
  dal?: string;
  al?: string;
}) {
  const fuso = useSalone().data?.fuso ?? null;
  const lettura = useServiziDelSalone();
  const oggi = fuso ? leggiData(oggiNelSalone(fuso)) : null;
  if (lettura.data !== undefined && fuso && oggi) {
    return (
      <Modulo
        dati={lettura.data}
        fuso={fuso}
        oggi={oggi}
        barbiere={barbiere}
        dal={leggiData(dal)}
        al={leggiData(al)}
      />
    );
  }
  return lettura.isError ? (
    <Contenitore>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-nuova-chiusura" />
    </Contenitore>
  ) : (
    <ModuloSkeleton />
  );
}

/** Il valore dopo `attesa` millisecondi senza cambiamenti. */
function useFermo<T>(valore: T, attesa: number): T {
  const [fermo, setFermo] = useState(valore);
  useEffect(() => {
    const t = setTimeout(() => setFermo(valore), attesa);
    return () => clearTimeout(t);
  }, [valore, attesa]);
  return fermo;
}

function Modulo({
  dati,
  fuso,
  oggi,
  barbiere,
  dal,
  al,
}: {
  dati: ServiziDelSalone;
  fuso: string;
  oggi: DataCalendario;
  barbiere?: string;
  dal: DataCalendario | null;
  al: DataCalendario | null;
}) {
  const soloLettura = useSoloLettura();
  const chiudi = useChiudi();
  const larghezzaOra = useLarghezzaRegolatore();
  // Chi manca: dall'indirizzo, altrimenti si sceglie (nessuna scelta di partenza: chiudere la
  // persona sbagliata avvisa clienti veri).
  const [chi, setChi] = useState<string | null | undefined>(() => {
    if (barbiere === 'salone') return null;
    return dati.barbieri.some((b) => b.id === barbiere) ? barbiere : undefined;
  });
  const [date, setDate] = useState(() => {
    const primo = dal && confrontaDate(dal, oggi) >= 0 ? dal : oggi;
    return { dal: primo, al: al && confrontaDate(al, primo) >= 0 ? al : primo };
  });
  const [alcuneOre, setAlcuneOre] = useState(false);
  const [ore, setOre] = useState(orePartenza);
  const [motivo, setMotivo] = useState('');
  const [erroreDate, setErroreDate] = useState<string | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [vediChi, setVediChi] = useState(false);
  const occupato = useRef(false);
  const adesso = useMinuto(true);

  // I barbieri attivi, più quello dell'indirizzo se è disattivato (il pannello di disattivazione
  // porta qui per chiudere i suoi giorni).
  const pillole = dati.barbieri.filter((b) => b.attivo || b.id === barbiere);

  const periodo = useMemo(
    () => periodoDaChiudere(testoData(date.dal), testoData(date.al), alcuneOre ? ore : null, fuso),
    [date, alcuneOre, ore, fuso],
  );
  const valido =
    periodo.fine.getTime() > periodo.inizio.getTime() && periodo.fine.getTime() > adesso;
  const richiesta = useMemo<RichiestaChiusura | null>(
    () => (chi === undefined || !valido ? null : { barbiere: chi, ...periodo }),
    [chi, valido, periodo],
  );
  const richiestaFerma = useFermo(richiesta, attesaAnteprima);
  const anteprima = useAnteprimaChiusura(richiestaFerma);
  // L'anteprima vale solo se è proprio quella del periodo sullo schermo: il pulsante dice un numero
  // di clienti, e deve essere quello vero.
  const aggiornata =
    richiesta !== null &&
    richiesta === richiestaFerma &&
    anteprima.data !== undefined &&
    !anteprima.isPlaceholderData;
  const dettaglio = aggiornata ? anteprima.data : undefined;

  const intere = giornateIntere(periodo.inizio, periodo.fine, fuso);
  const giorni = giorniToccati(periodo.inizio, periodo.fine, fuso);
  const unSoloGiorno = confrontaDate(date.dal, date.al) === 0;

  async function conferma() {
    if (occupato.current || !richiesta || !dettaglio) return;
    occupato.current = true;
    setAvviso(null);
    try {
      const id = await chiudi.mutateAsync({ ...richiesta, motivo });
      router.replace({ pathname: '/salone/chiusure/[id]', params: { id } });
    } catch (errore) {
      const e = erroreChiusura(errore);
      // Dopo ogni errore il gestionale si rilegge (anche l'anteprima): il conto resta vero.
      if (e.azione === 'periodo') setErroreDate(e.testo);
      else setAvviso(`${e.titolo}. ${e.testo}`);
      occupato.current = false;
    }
  }

  const titoloPulsante = dettaglio
    ? testoPulsanteChiudi(giorni, intere, dettaglio.totale)
    : chi === undefined
      ? 'Scegli chi manca'
      : intere
        ? testoPulsanteChiudi(giorni, true, 0)
        : 'Chiudi quelle ore';

  return (
    <Contenitore
      piede={
        <Pulsante
          titolo={titoloPulsante}
          onPress={() => void conferma()}
          inCaricamento={chiudi.isPending}
          disattivato={soloLettura || !dettaglio}
          testID="chiudi"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">{chi === null ? 'Chiusura.' : 'Assenza.'}</Titolo>
        <Testo colore="testoSecondario">
          Nei giorni chiusi non si prenota. Chi aveva un appuntamento riceve l’avviso con il tasto
          per riprenotare.
        </Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteChiusure}</AvvisoInLinea>
      ) : null}

      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>Chi manca</Etichetta>
        <GruppoScelte nome="Chi manca">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
            {pillole.map((b) => (
              <Pillola
                key={b.id}
                titolo={b.nome}
                selezionata={chi === b.id}
                onPress={() => setChi(b.id)}
                testID={`chi-${b.id}`}
              />
            ))}
            <Pillola
              titolo="Tutto il salone"
              selezionata={chi === null}
              onPress={() => setChi(null)}
              testID="chi-salone"
            />
          </View>
        </GruppoScelte>
      </View>

      <IntervalloDate
        dal={date.dal}
        al={date.al}
        onCambia={(nuove) => {
          setDate(nuove);
          setErroreDate(null);
        }}
        oggi={oggi}
        primo={oggi}
        massimoGiorni={366}
        errore={erroreDate}
        testID="date-chiusura"
      />

      <Interruttore
        etichetta="Solo alcune ore"
        descrizione={
          unSoloGiorno
            ? 'Per esempio il pomeriggio.'
            : 'Dall’ora del primo giorno all’ora dell’ultimo.'
        }
        acceso={alcuneOre}
        onCambia={(acceso) => {
          setAlcuneOre(acceso);
          setErroreDate(null);
        }}
        testID="alcune-ore"
      />
      {alcuneOre ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
            <CampoOra
              etichetta={unSoloGiorno ? 'Dalle' : 'Dalle, il primo giorno'}
              valore={ore.inizio}
              onCambia={(inizio) => setOre((o) => ({ ...o, inizio }))}
              massimo={unSoloGiorno ? Math.max(0, ore.fine - 15) : 24 * 60 - 15}
              testID="ore-inizio"
            />
          </View>
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
            <CampoOra
              etichetta={unSoloGiorno ? 'Alle' : 'Alle, l’ultimo giorno'}
              valore={ore.fine}
              onCambia={(fine) => setOre((o) => ({ ...o, fine }))}
              minimo={unSoloGiorno ? Math.min(24 * 60, ore.inizio + 15) : 15}
              testID="ore-fine"
            />
          </View>
        </View>
      ) : null}
      {chi !== undefined && !valido ? (
        <AvvisoInLinea tipo="errore">
          Quelle ore sono già passate: scegli un momento che deve ancora finire.
        </AvvisoInLinea>
      ) : null}

      <Campo
        etichetta="Motivo"
        value={motivo}
        onChangeText={setMotivo}
        maxLength={lunghezzaMotivo}
        autoCapitalize="sentences"
        autoComplete="off"
        returnKeyType="done"
        aiuto={aiutoMotivo}
        testID="motivo-chiusura"
      />

      {richiesta ? (
        <Anteprima
          dettaglio={dettaglio}
          errore={anteprima.isError && !aggiornata}
          onRiprova={() => void anteprima.refetch()}
          intere={intere}
          salone={chi === null}
          adesso={adesso}
          fuso={fuso}
          vediChi={vediChi}
          onVediChi={() => setVediChi((v) => !v)}
        />
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
    </Contenitore>
  );
}

function Anteprima({
  dettaglio,
  errore,
  onRiprova,
  intere,
  salone,
  adesso,
  fuso,
  vediChi,
  onVediChi,
}: {
  dettaglio: ReturnType<typeof useAnteprimaChiusura>['data'];
  errore: boolean;
  onRiprova: () => void;
  intere: boolean;
  salone: boolean;
  adesso: number;
  fuso: string;
  vediChi: boolean;
  onVediChi: () => void;
}) {
  if (errore) return <ErroreSezione onRiprova={onRiprova} testID="errore-anteprima" />;
  if (!dettaglio) {
    return (
      <GruppoSkeleton etichetta="Calcolo degli appuntamenti coinvolti">
        <View style={{ gap: tema.spazio.s }} testID="attesa-anteprima">
          <Skeleton larghezza="60%" altezza={tema.spazio.m} />
          <Skeleton altezza={tema.misura.pulsanteSecondario * 2} raggio="card" />
        </View>
      </GruppoSkeleton>
    );
  }
  const primo = dettaglio.appuntamenti[0];
  const emailDomani = testoEmailDomani(dettaglio.emailDomani);
  const senzaApp = testoSenzaApp(dettaglio.senzaApp);
  return (
    <View style={{ gap: tema.spazio.m }} testID="anteprima-chiusura">
      <View style={{ gap: tema.spazio.xs }}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            columnGap: tema.spazio.s,
          }}
        >
          <Etichetta testID="coinvolti">{testoCoinvolti(dettaglio.totale, intere)}</Etichetta>
          {dettaglio.appuntamenti.length > 0 ? (
            <AzioneTesto
              titolo={vediChi ? 'Nascondi' : 'Vedi chi sono'}
              colore="oro"
              onPress={onVediChi}
              testID="vedi-chi"
            />
          ) : null}
        </View>
        {vediChi && dettaglio.appuntamenti.length > 0 ? (
          <GruppoRighe testID="coinvolti-elenco">
            {dettaglio.appuntamenti.map((a, i) => {
              const quando = giornoEOraRiga(a.inizio, fuso);
              return (
                <RigaDiElenco
                  key={a.id}
                  titolo={a.cliente}
                  sottotitolo={[
                    a.servizio,
                    salone ? a.barbiere : null,
                    a.conApp ? null : 'senza app',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  valore={`${quando.giorno} ${quando.ora}`}
                  separatore={i < dettaglio.appuntamenti.length - 1}
                />
              );
            })}
          </GruppoRighe>
        ) : null}
      </View>
      {primo ? (
        <View style={{ gap: tema.spazio.xs }}>
          <Etichetta>Cosa leggono</Etichetta>
          <View
            style={{
              backgroundColor: tema.colori.superficie,
              borderRadius: tema.raggio.card,
              borderWidth: 1,
              borderColor: tema.colori.bordo,
              padding: tema.spazio.m,
              gap: tema.spazio.xxs,
            }}
            testID="messaggio-clienti"
          >
            <Testo stile="riga">Appuntamento annullato</Testo>
            <Testo>{anteprimaMessaggio(primo, fuso, new Date(adesso))}</Testo>
          </View>
          <Testo stile="secondario">
            Notifica ed email, con il tasto per riprenotare. Il motivo non lo leggono.
          </Testo>
        </View>
      ) : null}
      {emailDomani ? <AvvisoInLinea tipo="informazione">{emailDomani}</AvvisoInLinea> : null}
      {senzaApp ? <AvvisoInLinea tipo="informazione">{senzaApp}</AvvisoInLinea> : null}
    </View>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento della nuova chiusura">
        <View style={{ gap: tema.spazio.m }} testID="attesa-nuova-chiusura">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton
                key={i}
                larghezza={tema.misura.areaToccabileMinima * 2}
                altezza={tema.misura.areaToccabileMinima}
                raggio="pillola"
              />
            ))}
          </View>
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

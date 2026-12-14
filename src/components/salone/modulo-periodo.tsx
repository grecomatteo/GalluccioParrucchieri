// Un periodo di orario (dalla schermata 38): nome, date comprese (al massimo un anno) e la settimana
// tipo che in quei giorni vale al posto dell'orario base. Nuovo (`?chi=salone|<id>`, parte dalla
// settimana di base) o esistente (`?id=…`, con "Ripeti l'anno prossimo" ed "Elimina il periodo").
// Ogni salvataggio è una transazione del database (`salva_periodo`, `ripeti_periodo`,
// `elimina_periodo`); se lascia fuori degli appuntamenti si chiede conferma. Il nome non deve dire
// il motivo di un'assenza (OR-01): per le assenze ci sono le chiusure. Solo il proprietario.
import { router, useNavigation } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { ErroreSezione } from '@/components/home/sezione';
import { IntervalloDate } from '@/components/intervallo-date';
import {
  aggiungiGiorni,
  confrontaDate,
  leggiData,
  testoData,
  type DataCalendario,
} from '@/components/mini-calendario/mese';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import {
  GiorniSettimana,
  PannelloConferma,
  testoControllaGiorni,
  testoSenzaReteOrari,
  useSettimanaModulo,
} from '@/components/salone/giorni-settimana';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  chiave,
  controllaNomePeriodo,
  erroreOrario,
  lunghezzaNomePeriodo,
  testoErroreOrario,
  useEliminaPeriodo,
  useOrariDelSalone,
  useRipetiPeriodo,
  useSalvaPeriodo,
  useSoloLettura,
  type Chi,
  type OrariDelSalone,
  type Periodo,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { tema } from '@/theme';

export const aiutoNomePeriodo =
  'Per esempio Natale o Estate. Non scrivere il motivo di un’assenza: per le assenze ci sono le chiusure.';

/** I parametri dell'indirizzo: `id` per un periodo che c'è, `chi` per uno nuovo. */
export function ModuloPeriodo({ id, chi }: { id?: string; chi?: string }) {
  const lettura = useOrariDelSalone();
  if (lettura.data !== undefined) {
    const dati = lettura.data;
    if (id) {
      const periodo = dati.periodi.find((p) => p.id === id);
      if (!periodo) return <NonTrovato testo="Periodo non trovato." />;
      return <Modulo key={periodo.id} dati={dati} chi={periodo.barbiereId} periodo={periodo} />;
    }
    const scelto: Chi = chi === 'salone' ? null : (chi ?? '');
    if (scelto !== null && !dati.barbieri.some((b) => b.id === scelto))
      return <NonTrovato testo="Barbiere non trovato." />;
    return <Modulo key={chiave(scelto)} dati={dati} chi={scelto} periodo={null} />;
  }
  return lettura.isError ? (
    <Contenitore>
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-orari" />
    </Contenitore>
  ) : (
    <ModuloSkeleton />
  );
}

type Operazione = 'salva' | 'ripeti' | 'elimina';
type Pannello = { tipo: 'conferma'; quanti: number; operazione: Operazione } | { tipo: 'elimina' };

/** Oggi nel fuso del salone; senza fuso letto, oggi sul telefono. */
function oggiDa(dati: OrariDelSalone): DataCalendario {
  return (
    leggiData(dati.oggi) ?? (leggiData(new Date().toISOString().slice(0, 10)) as DataCalendario)
  );
}

function Modulo({
  dati,
  chi,
  periodo,
}: {
  dati: OrariDelSalone;
  chi: Chi;
  periodo: Periodo | null;
}) {
  const soloLettura = useSoloLettura();
  const salvataggio = useSalvaPeriodo();
  const ripetizione = useRipetiPeriodo();
  const eliminazione = useEliminaPeriodo();
  const navigazione = useNavigation();
  const oggi = oggiDa(dati);
  const [nome, setNome] = useState(periodo?.nome ?? '');
  const [erroreNome, setErroreNome] = useState<string | null>(null);
  const [date, setDate] = useState(() => ({
    dal: leggiData(periodo?.dal) ?? oggi,
    al: leggiData(periodo?.al) ?? aggiungiGiorni(oggi, 6),
  }));
  const [erroreDate, setErroreDate] = useState<string | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [pannello, setPannello] = useState<Pannello | null>(null);
  // Un periodo nuovo parte dalla settimana di base di chi; uno che c'è dalla sua.
  const stato = useSettimanaModulo(
    periodo?.fasce ?? dati.basi[chiave(chi)] ?? [],
    dati.basi.salone ?? [],
    () => setAvviso(null),
  );
  const occupato = useRef(false);
  const fatto = useRef(false);
  const inCorso = salvataggio.isPending || ripetizione.isPending || eliminazione.isPending;
  const nomeDiChi =
    chi === null ? 'Salone' : (dati.barbieri.find((b) => b.id === chi)?.nome ?? 'Barbiere');
  // Un periodo in corso si cambia anche se è cominciato prima di oggi.
  const primo = confrontaDate(date.dal, oggi) < 0 ? date.dal : oggi;

  function torna() {
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace('/salone/orari');
  }

  async function esegui(operazione: Operazione, conferma: boolean) {
    if (occupato.current || fatto.current) return;
    setAvviso(null);
    let daSalvare = null;
    if (operazione === 'salva') {
      const n = controllaNomePeriodo(nome);
      setErroreNome('errore' in n ? n.errore : null);
      const settimanaOk = stato.controlla();
      if ('errore' in n || !settimanaOk) {
        if (!settimanaOk) setAvviso(testoControllaGiorni);
        return;
      }
      daSalvare = {
        periodo: periodo?.id ?? null,
        chi,
        nome: n.nome,
        dal: testoData(date.dal),
        al: testoData(date.al),
        fasce: stato.fasce(),
      };
    }
    occupato.current = true;
    try {
      if (daSalvare) await salvataggio.mutateAsync({ periodo: daSalvare, conferma });
      else if (operazione === 'ripeti' && periodo)
        await ripetizione.mutateAsync({ id: periodo.id, conferma });
      else if (operazione === 'elimina' && periodo)
        await eliminazione.mutateAsync({ id: periodo.id, conferma });
      fatto.current = true;
      setPannello(null);
      torna();
    } catch (errore) {
      const e = erroreOrario(errore);
      if (e.azione === 'conferma') {
        setPannello({ tipo: 'conferma', quanti: e.quanti, operazione });
        return;
      }
      setPannello(null);
      if (e.azione === 'giorno') {
        stato.segnaGiorno(e.giorno, e.codice);
        setAvviso(testoControllaGiorni);
        return;
      }
      if (e.azione === 'date') {
        setErroreDate(e.testo);
        return;
      }
      setAvviso(testoErroreOrario(e));
    } finally {
      occupato.current = false;
    }
  }

  const pannelloConferma = pannello?.tipo === 'conferma' ? pannello : null;
  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Salva"
          onPress={() => void esegui('salva', false)}
          inCaricamento={salvataggio.isPending && pannello === null}
          disattivato={soloLettura || (inCorso && !salvataggio.isPending)}
          testID="salva-periodo"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Etichetta>{`Periodo · ${nomeDiChi}`}</Etichetta>
        <Titolo livello="m">
          {periodo
            ? /[.?!]$/.test(periodo.nome)
              ? periodo.nome
              : `${periodo.nome}.`
            : 'Nuovo periodo.'}
        </Titolo>
        <Testo colore="testoSecondario">
          Nei giorni del periodo vale questa settimana al posto dell’orario base.
        </Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteOrari}</AvvisoInLinea>
      ) : null}

      <Campo
        etichetta="Nome"
        value={nome}
        onChangeText={(v) => {
          setNome(v);
          setErroreNome(null);
        }}
        maxLength={lunghezzaNomePeriodo}
        autoCapitalize="sentences"
        autoComplete="off"
        returnKeyType="done"
        errore={erroreNome}
        aiuto={aiutoNomePeriodo}
        testID="nome-periodo"
      />
      <IntervalloDate
        dal={date.dal}
        al={date.al}
        onCambia={(nuove) => {
          setDate(nuove);
          setErroreDate(null);
        }}
        oggi={oggi}
        primo={primo}
        massimoGiorni={366}
        errore={erroreDate}
        testID="date-periodo"
      />

      <View style={{ gap: tema.spazio.xxs }}>
        <Etichetta>Settimana</Etichetta>
        <GiorniSettimana stato={stato} chiuso={chi === null ? 'Chiuso' : 'Riposo'} />
      </View>
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      {periodo ? (
        <View style={{ gap: tema.spazio.xs, marginTop: tema.spazio.s }}>
          <Pulsante
            titolo="Ripeti l’anno prossimo"
            variante="secondario"
            onPress={() => void esegui('ripeti', false)}
            inCaricamento={ripetizione.isPending && pannello === null}
            disattivato={soloLettura || (inCorso && !ripetizione.isPending)}
            testID="ripeti-periodo"
          />
          <Pulsante
            titolo="Elimina il periodo"
            variante="secondario"
            icona="elimina"
            onPress={() => setPannello({ tipo: 'elimina' })}
            disattivato={soloLettura || inCorso}
            testID="elimina-periodo"
          />
        </View>
      ) : null}

      <PannelloConferma
        quanti={pannelloConferma?.quanti ?? null}
        inCorso={inCorso}
        onConferma={() => pannelloConferma && void esegui(pannelloConferma.operazione, true)}
        onChiudi={() => setPannello(null)}
      />
      <PannelloDalBasso
        visibile={pannello?.tipo === 'elimina'}
        onChiudi={() => setPannello(null)}
        chiudibile={!eliminazione.isPending}
        titolo={periodo ? `Eliminare ${periodo.nome}?` : undefined}
      >
        <View style={{ gap: tema.spazio.m }} testID="pannello-elimina-periodo">
          <Testo colore="testoSecondario">
            Nei suoi giorni torna a valere l’orario base. Non si può annullare.
          </Testo>
          <Pulsante
            titolo="Sì, elimina"
            variante="pericolo"
            inCaricamento={eliminazione.isPending}
            onPress={() => void esegui('elimina', false)}
            testID="conferma-elimina-periodo"
          />
          <Pulsante
            titolo="Annulla"
            variante="secondario"
            disattivato={eliminazione.isPending}
            onPress={() => setPannello(null)}
          />
        </View>
      </PannelloDalBasso>
    </Contenitore>
  );
}

function NonTrovato({ testo }: { testo: string }) {
  return (
    <Contenitore>
      <View style={{ gap: tema.spazio.s }} testID="periodo-non-trovato">
        <Titolo livello="m">{testo}</Titolo>
        <Testo colore="testoSecondario">
          Forse è appena stato cambiato o tolto. Gli orari di adesso sono nella pagina degli orari.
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
      <GruppoSkeleton etichetta="Caricamento del periodo">
        <View style={{ gap: tema.spazio.m }} testID="attesa-periodo">
          <Skeleton larghezza="60%" altezza={tema.spazio.xl} />
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
          <Skeleton altezza={tema.misura.campo} raggio="controllo" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} altezza={tema.spazio.xl} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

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
import { Campo, type RiferimentoCampo } from '@/components/campo';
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
  ContenutoLasciatiFuori,
  GiorniSettimana,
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
  testoLasciatiFuori,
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
import { conPunto } from '@/lib/testi-comuni';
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

/** Oggi nel fuso del salone; senza fuso letto, oggi sul telefono (data locale, non UTC). */
function oggiDa(dati: OrariDelSalone): DataCalendario {
  const ora = new Date();
  const locale = `${ora.getFullYear()}-${String(ora.getMonth() + 1).padStart(2, '0')}-${String(ora.getDate()).padStart(2, '0')}`;
  return leggiData(dati.oggi) ?? (leggiData(locale) as DataCalendario);
}

const titoliConferma: Record<Operazione, string> = {
  salva: 'Salva lo stesso',
  ripeti: 'Ripeti lo stesso',
  elimina: 'Elimina lo stesso',
};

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
  // Mentre il pannello si chiude mostra l'ultimo contenuto (niente scambio a metà animazione).
  const [ultimoPannello, setUltimoPannello] = useState<Pannello | null>(null);
  if (pannello !== null && pannello !== ultimoPannello) setUltimoPannello(pannello);
  const mostrato = pannello ?? ultimoPannello;
  const campoNome = useRef<RiferimentoCampo>(null);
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
  // Un periodo in corso si cambia anche se è cominciato prima di oggi: il primo giorno ammesso
  // è il suo inizio salvato, anche dopo aver spostato "Dal" in avanti.
  const inizioSalvato = leggiData(periodo?.dal);
  const primo = inizioSalvato && confrontaDate(inizioSalvato, oggi) < 0 ? inizioSalvato : oggi;
  // "Ripeti" ed "Elimina" partono dal periodo salvato: con modifiche non salvate le perderebbero.
  const modificato =
    periodo !== null &&
    (nome.trim() !== periodo.nome ||
      testoData(date.dal) !== periodo.dal ||
      testoData(date.al) !== periodo.al ||
      !stato.invariata());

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
        // Il nome sta in cima: il fuoco lo porta in vista anche con la pagina scorsa.
        else campoNome.current?.focus();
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
        // L'errore sta sotto le date, in cima: qui sotto si dice dove guardare.
        setAvviso('Controlla le date, in alto.');
        return;
      }
      setAvviso(testoErroreOrario(e));
    } finally {
      occupato.current = false;
    }
  }

  return (
    <Contenitore
      avviso={avviso}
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
        <Titolo livello="m">{periodo ? conPunto(periodo.nome) : 'Nuovo periodo.'}</Titolo>
        <Testo colore="testoSecondario">
          Nei giorni del periodo vale questa settimana al posto dell’orario base.
        </Testo>
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteOrari}</AvvisoInLinea>
      ) : null}

      <Campo
        ref={campoNome}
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
        onSubmitEditing={() => void esegui('salva', false)}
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
            disattivato={soloLettura || modificato || (inCorso && !ripetizione.isPending)}
            testID="ripeti-periodo"
          />
          <Pulsante
            titolo="Elimina il periodo"
            variante="pericolo"
            onPress={() => setPannello({ tipo: 'elimina' })}
            disattivato={soloLettura || modificato || inCorso}
            testID="elimina-periodo"
          />
          {modificato ? (
            <Testo stile="secondario" colore="testoSecondario" testID="salva-prima">
              Salva prima le modifiche: ripetere ed eliminare partono dal periodo salvato.
            </Testo>
          ) : null}
        </View>
      ) : null}

      {/* Un pannello solo: eliminare può finire in "N restano fuori", e due pannelli che si
          scambiano nello stesso istante su iPhone non si aprono. */}
      <PannelloDalBasso
        visibile={pannello !== null}
        onChiudi={() => setPannello(null)}
        chiudibile={!inCorso}
        titolo={
          mostrato?.tipo === 'conferma'
            ? testoLasciatiFuori(mostrato.quanti)
            : periodo
              ? `Eliminare ${periodo.nome}?`
              : undefined
        }
      >
        {mostrato?.tipo === 'conferma' ? (
          <ContenutoLasciatiFuori
            quanti={mostrato.quanti}
            inCorso={inCorso}
            titoloConferma={titoliConferma[mostrato.operazione]}
            onConferma={() => void esegui(mostrato.operazione, true)}
            onChiudi={() => setPannello(null)}
          />
        ) : (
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
              titolo="No, lo tengo"
              variante="secondario"
              disattivato={eliminazione.isPending}
              onPress={() => setPannello(null)}
            />
          </View>
        )}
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
function Contenitore({
  children,
  piede,
  avviso,
}: {
  children: ReactNode;
  piede?: ReactNode;
  /** L'avviso in fondo alla pagina: quando compare ci si va. */
  avviso?: unknown;
}) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede} inFondoQuando={avviso}>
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

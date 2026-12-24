// Il modulo di un servizio (schermata 37), nuovo o da cambiare: nome, descrizione per i clienti,
// durata, prezzo, chi lo fa (con la sua durata, se ci mette di più o di meno) e se i clienti lo
// vedono. Si salva tutto insieme (`salva_servizio`, migrazione 0041). Se il cambio tocca
// appuntamenti futuri (servizio nascosto, barbiere tolto) il database si ferma e il pannello chiede
// conferma con il numero. "Elimina il servizio" c'è solo per un servizio senza appuntamenti: con
// appuntamenti il pannello propone di nasconderlo.
import { router, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { CampoPrezzo } from '@/components/campo-prezzo';
import { Casella } from '@/components/casella';
import { ErroreSezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { CampoDurata, useLarghezzaRegolatore } from '@/components/regolatore';
import { RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import {
  erroreServizio,
  limitiServizio,
  testoAppuntamentiFuturi,
  testoErroreServizio,
  useEliminaServizio,
  useSalvaServizio,
  useServiziDelSalone,
  useSoloLettura,
  validaServizio,
  valoriIniziali,
  type BarbiereDelSalone,
  type CampoServizio,
  type ServizioDelSalone,
  type ValoriModuloServizio,
} from '@/lib/gestionale';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';

import { Contenitore, testoSenzaReteServizi } from './elenco-servizi';

const elencoServizi = '/salone/servizi';

/** `id` null: un servizio nuovo. */
export function ModuloServizio({ id }: { id: string | null }) {
  const lettura = useServiziDelSalone();
  if (lettura.data === undefined) {
    return lettura.isError ? (
      <Contenitore>
        <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-servizio" />
      </Contenitore>
    ) : (
      <ModuloSkeleton />
    );
  }
  const servizio = id === null ? null : (lettura.data.servizi.find((s) => s.id === id) ?? null);
  if (id !== null && servizio === null) return <ServizioNonTrovato />;
  return <Modulo key={id ?? 'nuovo'} servizio={servizio} barbieri={lettura.data.barbieri} />;
}

type Pannello =
  | { tipo: 'elimina' }
  | { tipo: 'ha_appuntamenti'; testo: string }
  | { tipo: 'conferma'; quanti: number; dati: ValoriModuloServizio };

function Modulo({
  servizio,
  barbieri,
}: {
  servizio: ServizioDelSalone | null;
  barbieri: readonly BarbiereDelSalone[];
}) {
  const [valori, setValori] = useState(() => valoriIniziali(servizio, barbieri));
  const [errori, setErrori] = useState<Partial<Record<CampoServizio, string>>>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [pannello, setPannello] = useState<Pannello | null>(null);
  const salvataggio = useSalvaServizio();
  const eliminazione = useEliminaServizio();
  const soloLettura = useSoloLettura();
  const navigazione = useNavigation();
  // Il pulsante si blocca da solo, "Fatto" sulla tastiera e il pannello no: un ref ferma subito il
  // secondo invio (lo stato di React arriverebbe al render dopo).
  const occupato = useRef(false);
  const campoNome = useRef<RiferimentoCampo>(null);
  const campoDescrizione = useRef<RiferimentoCampo>(null);
  const campoPrezzo = useRef<RiferimentoCampo>(null);
  /** Porta il fuoco sul campo con l'errore (la durata ha i suoi pulsanti, niente fuoco). */
  function fuocoSu(campo: CampoServizio) {
    if (campo === 'nome') campoNome.current?.focus();
    else if (campo === 'descrizione') campoDescrizione.current?.focus();
    else if (campo === 'prezzo') campoPrezzo.current?.focus();
  }
  const attivi = barbieri.filter((b) => b.attivo);
  const nuovo = servizio === null;

  function cambia(nuovi: Partial<ValoriModuloServizio>, campo?: CampoServizio) {
    setValori((v) => ({ ...v, ...nuovi }));
    if (campo) setErrori((e) => (e[campo] ? { ...e, [campo]: undefined } : e));
  }

  function scegli(barbiere: string, scelto: boolean) {
    setValori((v) => {
      const barbieri = new Map(v.barbieri);
      if (scelto) barbieri.set(barbiere, null);
      else barbieri.delete(barbiere);
      return { ...v, barbieri };
    });
  }

  function durataDi(barbiere: string, durata: number) {
    setValori((v) => {
      const barbieri = new Map(v.barbieri);
      barbieri.set(barbiere, durata === v.durataMinuti ? null : durata);
      return { ...v, barbieri };
    });
  }

  function torna() {
    // Solo se la pagina è ancora quella in vista.
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(elencoServizi);
  }

  async function salva(da: ValoriModuloServizio, conferma: boolean) {
    if (occupato.current) return;
    setAvviso(null);
    const esito = validaServizio(servizio?.id ?? null, da, barbieri);
    if (esito.dati === null) {
      setPannello(null);
      setErrori(esito.errori);
      const primo = (['nome', 'descrizione', 'prezzo'] as const).find((c) => esito.errori[c]);
      if (primo) fuocoSu(primo);
      return;
    }
    setErrori({});
    occupato.current = true;
    try {
      await salvataggio.mutateAsync({ dati: esito.dati, conferma });
      setPannello(null);
      torna();
    } catch (errore) {
      const e = erroreServizio(errore);
      if (e.azione === 'conferma') {
        setPannello({ tipo: 'conferma', quanti: e.quanti, dati: da });
        return;
      }
      setPannello(null);
      if (e.azione === 'campo' && e.campo !== 'barbieri') {
        setErrori({ [e.campo]: e.testo });
        fuocoSu(e.campo);
        return;
      }
      setAvviso(e.azione === 'rete' ? testoSenzaReteServizi : testoErroreServizio(e));
    } finally {
      occupato.current = false;
    }
  }

  async function elimina() {
    if (occupato.current || servizio === null) return;
    occupato.current = true;
    try {
      await eliminazione.mutateAsync(servizio.id);
      setPannello(null);
      torna();
    } catch (errore) {
      const e = erroreServizio(errore);
      if (e.azione === 'ha_appuntamenti') {
        setPannello({
          tipo: 'ha_appuntamenti',
          testo: valori.attivo
            ? e.testo
            : 'Un servizio con appuntamenti, anche passati, resta nello storico dei clienti. È già nascosto: i clienti non lo vedono.',
        });
        return;
      }
      setPannello(null);
      setAvviso(e.azione === 'rete' ? testoSenzaReteServizi : testoErroreServizio(e));
    } finally {
      occupato.current = false;
    }
  }

  const inCorso = salvataggio.isPending || eliminazione.isPending;
  const senzaBarbieri = valori.attivo && attivi.every((b) => !valori.barbieri.has(b.id));

  return (
    <Contenitore
      piede={
        <Pulsante
          titolo={nuovo ? 'Aggiungi servizio' : 'Salva'}
          onPress={() => void salva(valori, false)}
          inCaricamento={salvataggio.isPending && pannello === null}
          disattivato={soloLettura || eliminazione.isPending}
          testID="salva-servizio"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">{nuovo ? 'Nuovo servizio.' : conPunto(servizio.nome)}</Titolo>
        {nuovo ? (
          <Testo colore="testoSecondario">
            I clienti lo vedono appena lo aggiungi, alla fine dell’elenco.
          </Testo>
        ) : null}
      </View>

      <Campo
        ref={campoNome}
        etichetta="Nome"
        value={valori.nome}
        onChangeText={(nome) => cambia({ nome }, 'nome')}
        errore={errori.nome}
        placeholder="Taglio, Barba, Taglio e barba…"
        maxLength={limitiServizio.nome + 20}
        autoComplete="off"
        autoCapitalize="sentences"
        returnKeyType="next"
        onSubmitEditing={() => campoDescrizione.current?.focus()}
        testID="campo-nome"
      />
      <Campo
        ref={campoDescrizione}
        etichetta="Descrizione per i clienti"
        value={valori.descrizione}
        onChangeText={(descrizione) => cambia({ descrizione }, 'descrizione')}
        errore={errori.descrizione}
        aiuto={testoCaratteri(valori.descrizione)}
        placeholder="Facoltativa: cosa comprende"
        multiline
        textAlignVertical="top"
        maxLength={limitiServizio.descrizione + 50}
        autoComplete="off"
        autoCapitalize="sentences"
        testID="campo-descrizione"
      />
      <CampoDurata
        etichetta="Durata"
        valore={valori.durataMinuti}
        onCambia={(durataMinuti) => cambia({ durataMinuti }, 'durata')}
        errore={errori.durata}
        aiuto="Il tempo che l’agenda tiene libero."
        testID="campo-durata"
      />
      <CampoPrezzo
        ref={campoPrezzo}
        etichetta="Prezzo"
        centesimi={valori.prezzoCentesimi}
        onCambia={(prezzoCentesimi) => cambia({ prezzoCentesimi }, 'prezzo')}
        errore={errori.prezzo}
        placeholder="18"
        testID="campo-prezzo"
      />

      <View style={{ gap: tema.spazio.s }}>
        <View style={{ gap: tema.spazio.xxs }}>
          <Etichetta>Chi lo fa</Etichetta>
          <Testo stile="secondario">
            Se un barbiere ci mette di più o di meno, cambia solo la sua durata: il prezzo resta lo
            stesso.
          </Testo>
        </View>
        {attivi.length === 0 ? (
          <Testo colore="testoSecondario">
            Nessun barbiere attivo: aggiungine uno in Barbieri.
          </Testo>
        ) : (
          attivi.map((b) => (
            <BarbiereDelServizio
              key={b.id}
              barbiere={b}
              scelto={valori.barbieri.has(b.id)}
              durata={valori.barbieri.get(b.id) ?? valori.durataMinuti}
              onScegli={(scelto) => scegli(b.id, scelto)}
              onDurata={(durata) => durataDi(b.id, durata)}
            />
          ))
        )}
        {senzaBarbieri && attivi.length > 0 ? (
          <AvvisoInLinea tipo="informazione">
            Senza barbieri i clienti non lo vedono: sceglilo per almeno uno.
          </AvvisoInLinea>
        ) : null}
      </View>

      <Interruttore
        etichetta="Visibile ai clienti"
        descrizione={
          valori.attivo
            ? 'I clienti lo vedono e lo prenotano.'
            : 'Resta nell’agenda e nello storico, ma non si prenota.'
        }
        acceso={valori.attivo}
        onCambia={(attivo) => cambia({ attivo })}
        testID="interruttore-visibile"
      />

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteServizi}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}

      {nuovo ? null : (
        <RigaDiElenco
          titolo="Elimina il servizio"
          icona="elimina"
          pericolo
          separatore={false}
          inCorso={eliminazione.isPending}
          onPress={() => {
            if (!soloLettura && !inCorso) setPannello({ tipo: 'elimina' });
          }}
          testID="elimina-servizio"
        />
      )}

      <PannelloDelServizio
        pannello={pannello}
        nome={servizio?.nome ?? ''}
        attivo={valori.attivo}
        salvataggio={salvataggio.isPending}
        eliminazione={eliminazione.isPending}
        onChiudi={() => {
          if (!inCorso) setPannello(null);
        }}
        onConferma={(da) => void salva(da, true)}
        onElimina={() => void elimina()}
        onNascondi={() => {
          const da = { ...valori, attivo: false };
          setValori(da);
          void salva(da, false);
        }}
      />
    </Contenitore>
  );
}

/** "120 di 500" quando si avvicina il limite; prima niente. */
function testoCaratteri(testo: string): string | undefined {
  const usati = testo.trim().length;
  return usati >= limitiServizio.descrizione - 100
    ? `${usati} di ${limitiServizio.descrizione} caratteri`
    : undefined;
}

/** Un barbiere: la casella e, se lo fa, la sua durata (di partenza quella del servizio). */
function BarbiereDelServizio({
  barbiere,
  scelto,
  durata,
  onScegli,
  onDurata,
}: {
  barbiere: BarbiereDelSalone;
  scelto: boolean;
  durata: number;
  onScegli: (scelto: boolean) => void;
  onDurata: (durata: number) => void;
}) {
  const larghezza = useLarghezzaRegolatore('durata');
  return (
    <View
      testID={`barbiere-${barbiere.id}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: tema.spazio.s,
        padding: tema.spazio.s,
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: scelto ? tema.colori.bordoForte : tema.colori.bordo,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <Casella
        etichetta={barbiere.nome}
        selezionata={scelto}
        onCambia={onScegli}
        style={{ flexGrow: 1, minHeight: tema.misura.campo }}
        testID={`scegli-${barbiere.id}`}
      />
      {scelto ? (
        <View style={{ width: larghezza, maxWidth: '100%' }}>
          <CampoDurata
            etichetta={`Durata di ${barbiere.nome}`}
            etichettaVisibile={false}
            valore={durata}
            onCambia={onDurata}
            testID={`durata-${barbiere.id}`}
          />
        </View>
      ) : null}
    </View>
  );
}

function PannelloDelServizio({
  pannello,
  nome,
  attivo,
  salvataggio,
  eliminazione,
  onChiudi,
  onConferma,
  onElimina,
  onNascondi,
}: {
  pannello: Pannello | null;
  nome: string;
  attivo: boolean;
  salvataggio: boolean;
  eliminazione: boolean;
  onChiudi: () => void;
  onConferma: (da: ValoriModuloServizio) => void;
  onElimina: () => void;
  onNascondi: () => void;
}) {
  const occupato = salvataggio || eliminazione;
  // Mentre si chiude (l'animazione dura ancora un attimo) il pannello mostra l'ultimo contenuto:
  // senza, per un istante tornerebbe "Eliminare …?" con "Sì, elimina" ancora toccabile.
  const [ultimo, setUltimo] = useState<Pannello | null>(pannello);
  if (pannello !== null && pannello !== ultimo) setUltimo(pannello);
  const mostrato = pannello ?? ultimo;
  const titolo =
    mostrato?.tipo === 'conferma'
      ? `Tocca ${testoAppuntamentiFuturi(mostrato.quanti)}`
      : mostrato?.tipo === 'ha_appuntamenti'
        ? 'Ha già degli appuntamenti'
        : `Eliminare ${nome}?`;
  return (
    <PannelloDalBasso visibile={pannello !== null} onChiudi={onChiudi} titolo={titolo}>
      <View style={{ gap: tema.spazio.m }} testID={`pannello-${pannello?.tipo ?? 'chiuso'}`}>
        {mostrato?.tipo === 'conferma' ? (
          <>
            <Testo colore="testoSecondario">
              {mostrato.quanti === 1
                ? 'Resta in agenda: il cliente potrà disdirlo, ma non spostarlo.'
                : 'Restano in agenda: i clienti potranno disdirli, ma non spostarli.'}
            </Testo>
            <Pulsante
              titolo="Salva lo stesso"
              inCaricamento={salvataggio}
              onPress={() => onConferma(mostrato.dati)}
              testID="conferma-salva"
            />
          </>
        ) : mostrato?.tipo === 'ha_appuntamenti' ? (
          <>
            <Testo colore="testoSecondario">{mostrato.testo}</Testo>
            {attivo ? (
              <Pulsante
                titolo="Nascondi ai clienti"
                inCaricamento={salvataggio}
                onPress={onNascondi}
                testID="nascondi-servizio"
              />
            ) : null}
          </>
        ) : (
          <>
            <Testo colore="testoSecondario">
              Sparisce dall’elenco dei servizi. Non si può annullare.
            </Testo>
            <Pulsante
              titolo="Sì, elimina"
              variante="pericolo"
              inCaricamento={eliminazione}
              onPress={onElimina}
              testID="conferma-elimina"
            />
          </>
        )}
        <Pulsante
          titolo={mostrato?.tipo === 'ha_appuntamenti' && !attivo ? 'Ho capito' : 'Annulla'}
          variante="secondario"
          disattivato={occupato}
          onPress={onChiudi}
          testID="annulla-pannello"
        />
      </View>
    </PannelloDalBasso>
  );
}

function ServizioNonTrovato() {
  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Torna ai servizi"
          variante="secondario"
          onPress={() => router.replace(elencoServizi)}
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }} testID="servizio-non-trovato">
        <Titolo livello="m">Servizio non trovato.</Titolo>
        <Testo colore="testoSecondario">
          Forse è stato eliminato da un altro dispositivo. Torna all’elenco per vedere i servizi di
          adesso.
        </Testo>
      </View>
    </Contenitore>
  );
}

function ModuloSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento del servizio">
        <View style={{ gap: tema.spazio.m }} testID="attesa-servizio">
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="controllo" />
          ))}
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={`b${i}`} altezza={tema.misura.campo + tema.spazio.l} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

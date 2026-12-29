// "Collega a un account": dalla scheda di un cliente senza app si sceglie il suo account (prima chi ha
// lo stesso telefono, poi la ricerca), si controllano i due nomi e si passa la storia. Solo il
// proprietario, con la persona davanti: non si annulla.
import { usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoAttesaLunga, useAttesaLunga } from '@/components/attesa-lunga';
import { AvvisoInLinea } from '@/components/avviso';
import { Campo } from '@/components/campo';
import { ErroreSezione, Sezione } from '@/components/home/sezione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testata } from '@/components/testata';
import { Testo, Titolo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import {
  anteprimaCollega,
  erroreDelSalone,
  esitoIncerto,
  finaleTelefono,
  giornoNelSalone,
  lunghezzaMassimaRicerca,
  nomeIntero,
  quandoScheda,
  rigaElenco,
  sovrappostiDaErrore,
  testoCarta,
  testoDaCercare,
  testoErroreCollega,
  testoEsitoCollega,
  unisciClienti,
  useCollegaCliente,
  useElencoClienti,
  useSchedaCliente,
  useSoloLettura,
  type EsitoCollega,
  type SchedaCliente,
  type Sovrapposto,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { adessoServer } from '@/lib/orologio';
import { leggiIstante } from '@/lib/salone/appuntamento';
import { TempoScaduto } from '@/lib/tempo-massimo';
import { tema } from '@/theme';
import { useFinestraPiccola, useInColonna } from '@/theme/scala-sito';

import { ClienteNonTrovato, SchedaClienteSkeleton } from './scheda-cliente';

export type PropsCollegaCliente = {
  /** L'id della scheda senza app già controllato; null se non è un uuid. */
  id: string | null;
  attiva: boolean;
  fuso: string;
  onIndietro: () => void;
  onAppuntamento: (id: string) => void;
  /** La fine giornata del giorno (AAAA-MM-GG), dove si dice se è venuto. */
  onPresenza: (giorno: string) => void;
  /** Appena collegato: la scheda di prima non c'è più, e "indietro" non deve tornarci. */
  onCollegato: () => void;
  /** Si apre la scheda dell'account. */
  onFatto: (account: string) => void;
};

type Fatto = { account: SchedaCliente; esito: EsitoCollega | null };
type Errore = { testo: string; sovrapposti: Sovrapposto[] };

/** Oltre, si scrive meglio la ricerca invece di scorrere. */
const massimoTrovati = 20;

export function CollegaCliente(props: PropsCollegaCliente) {
  const { id, attiva, onIndietro, onCollegato, onFatto } = props;
  const lettura = useSchedaCliente(id, { attiva });
  const spazioSotto = useSpazioSottoIlMenu();
  const [scelto, setScelto] = useState<string | null>(null);
  const [fatto, setFatto] = useState<Fatto | null>(null);
  const [errore, setErrore] = useState<Errore | null>(null);
  // L'account di un tentativo senza risposta: può essere arrivato, anche se poi se ne guarda un altro.
  const [incerto, setIncerto] = useState<string | null>(null);
  // Sta qui e non nella conferma: l'esito deve arrivare anche se intanto la scheda sparisce.
  const collega = useCollegaCliente();
  const inVolo = useRef(false);
  // Non si annulla: uscendo adesso nessuno leggerebbe com'è andata.
  usePreventRemove(collega.isPending);
  const scheda = lettura.data;
  const nonTrovato =
    id === null || (lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato');

  function conferma(account: SchedaCliente) {
    if (id === null || inVolo.current) return;
    inVolo.current = true;
    setErrore(null);
    const dopoIncerto = incerto === account.id;
    collega.mutate(
      { scheda: id, cliente: account.id, incerto: dopoIncerto },
      {
        onSuccess: (esito) => {
          setFatto({ account, esito });
          onCollegato();
        },
        onError: (e) => {
          // Fermato prima di partire: quello di prima può essere arrivato, vale il suo messaggio.
          const mostrato =
            dopoIncerto && (e as { code?: unknown }).code === 'senza_rete' ? new TempoScaduto() : e;
          if (esitoIncerto(mostrato)) setIncerto(account.id);
          setErrore({
            testo: testoErroreCollega(mostrato),
            sovrapposti: sovrappostiDaErrore(mostrato),
          });
        },
        onSettled: () => {
          inVolo.current = false;
        },
      },
    );
  }

  let contenuto;
  if (fatto) {
    contenuto = (
      <View style={{ gap: tema.spazio.l }} testID="collegato">
        <Titolo livello="m">Collegato.</Titolo>
        <View style={{ gap: tema.spazio.xs }}>
          <Testo stile="riga">{nomeIntero(fatto.account)}</Testo>
          <TestoVivo colore="testoSecondario">
            {testoEsitoCollega(fatto.esito, fatto.account.carta?.totale ?? 0)}
          </TestoVivo>
        </View>
        <Pulsante
          titolo="Apri la sua scheda"
          onPress={() => onFatto(fatto.account.id)}
          testID="apri-account"
        />
      </View>
    );
  } else if (nonTrovato && incerto && !collega.isPending) {
    // Con ogni probabilità è passata sull'account del tentativo rimasto senza risposta.
    contenuto = (
      <View style={{ gap: tema.spazio.m }} testID="scheda-passata">
        <Titolo livello="m">La scheda non c’è più.</Titolo>
        <Testo colore="testoSecondario">
          Se l’hai appena collegata è andata bene: controlla i timbri sul suo account.
        </Testo>
        <Pulsante titolo="Apri l’account" onPress={() => onFatto(incerto)} testID="apri-account" />
      </View>
    );
  } else if (nonTrovato && scelto && !collega.isPending) {
    contenuto = (
      <View style={{ gap: tema.spazio.m }} testID="scheda-tolta">
        <Titolo livello="m">La scheda non c’è più.</Titolo>
        <Testo colore="testoSecondario">
          Qualcuno l’ha appena collegata o cancellata. Da qui non è cambiato niente.
        </Testo>
        <Pulsante titolo="Torna ai clienti" onPress={onIndietro} testID="torna-ai-clienti" />
      </View>
    );
  } else if (nonTrovato && !collega.isPending) {
    contenuto = <ClienteNonTrovato onIndietro={onIndietro} />;
  } else if (!scheda) {
    contenuto = lettura.isError ? (
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="collega-errore" />
    ) : (
      <SchedaClienteSkeleton />
    );
  } else if (scheda.tipo === 'app' || scheda.candidati === null) {
    contenuto = (
      <View style={{ gap: tema.spazio.m }} testID="non-si-collega">
        <Titolo livello="m">
          {scheda.tipo === 'app' ? 'Ha già l’app.' : 'Lo fa il proprietario.'}
        </Titolo>
        <Testo colore="testoSecondario">
          {scheda.tipo === 'app'
            ? `${nomeIntero(scheda)} ha già il suo account: non c’è niente da collegare.`
            : 'Può collegare un cliente solo il proprietario.'}
        </Testo>
        <Pulsante titolo="Torna indietro" variante="secondario" onPress={onIndietro} />
      </View>
    );
  } else if (scelto) {
    contenuto = (
      <Conferma
        attiva={attiva}
        fuso={props.fuso}
        scheda={scheda}
        account={scelto}
        errore={errore}
        inCorso={collega.isPending}
        riletta={lettura.isFetchedAfterMount && !lettura.isError}
        // Il tentativo rimasto senza risposta può ancora arrivare: prima si rilegge la scheda.
        cambiabile={incerto === null || (!lettura.isFetching && !lettura.isError)}
        incerto={incerto === scelto}
        onConferma={conferma}
        onCambia={() => {
          setErrore(null);
          setScelto(null);
        }}
        onSovrapposto={(s) => {
          // Al ritorno l'appuntamento può essere già spostato.
          setErrore(null);
          if (s.cosaFare === 'sposta') return props.onAppuntamento(s.id);
          const inizio = leggiIstante(s.inizio);
          const giorno = inizio && giornoNelSalone(inizio, props.fuso);
          if (giorno) props.onPresenza(giorno);
        }}
      />
    );
  } else {
    contenuto = (
      <Scelta scheda={scheda} candidati={scheda.candidati} attiva={attiva} onScegli={setScelto} />
    );
  }

  return (
    <SchermataModulo
      conTestata
      spazioInFondo={spazioSotto}
      soloTesto={!scheda && !nonTrovato && !lettura.isError}
      inCimaQuando={fatto ? 'fatto' : (scelto ?? 'scelta')}
    >
      <Testata
        etichetta="Cliente"
        onIndietro={fatto ? () => onFatto(fatto.account.id) : onIndietro}
      />
      {contenuto}
    </SchermataModulo>
  );
}

function Scelta({
  scheda,
  candidati,
  attiva,
  onScegli,
}: {
  scheda: SchedaCliente;
  candidati: NonNullable<SchedaCliente['candidati']>;
  attiva: boolean;
  onScegli: (id: string) => void;
}) {
  const [scritto, setScritto] = useState('');
  const daCercare = testoDaCercare(scritto) !== null;
  const { lettura, cercato } = useElencoClienti(scritto, 'con_app', {
    attiva: attiva && daCercare,
  });
  const trovati = lettura.data ? unisciClienti(lettura.data.pages) : null;
  // Mentre si aspetta la pausa dopo l'ultima lettera i risultati sono ancora quelli di prima.
  const mostrati = daCercare && cercato !== null ? trovati : null;
  return (
    <View style={{ gap: tema.spazio.traGruppi }}>
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Chi è nell’app?</Titolo>
        <Testo colore="testoSecondario">
          {`Appuntamenti, timbri e sconti di ${nomeIntero(scheda)} passano sul suo account.`}
        </Testo>
      </View>
      {candidati.length > 0 ? (
        <Sezione titolo="Stesso telefono" testID="collega-candidati">
          <GruppoRighe>
            {candidati.map((c, i) => (
              <RigaDiElenco
                key={c.id}
                titolo={nomeIntero(c)}
                sottotitolo={finaleTelefono(c.telefonoFinale) ?? undefined}
                separatore={i < candidati.length - 1}
                onPress={() => onScegli(c.id)}
                testID={`account-${c.id}`}
              />
            ))}
          </GruppoRighe>
        </Sezione>
      ) : null}
      <View style={{ gap: tema.spazio.m }}>
        <Campo
          etichetta={
            candidati.length > 0 ? 'Oppure cerca tra chi ha l’app' : 'Cerca tra chi ha l’app'
          }
          icona="cerca"
          placeholder="Nome, cognome o telefono"
          value={scritto}
          onChangeText={setScritto}
          autoCapitalize="words"
          autoComplete="off"
          autoCorrect={false}
          returnKeyType="search"
          maxLength={lunghezzaMassimaRicerca}
          testID="cerca-account"
        />
        {!daCercare ? null : mostrati && mostrati.length > 0 ? (
          <GruppoRighe>
            {mostrati.slice(0, massimoTrovati).map((c, i, righe) => (
              <RigaDiElenco
                key={c.id}
                titolo={c.nome}
                // Collegare all'account sbagliato non si disfa da qui: le cifre si vedono sempre.
                sottotitolo={rigaElenco(c, true)}
                separatore={i < righe.length - 1}
                onPress={() => onScegli(c.id)}
                testID={`account-${c.id}`}
              />
            ))}
          </GruppoRighe>
        ) : mostrati ? (
          <TestoVivo colore="testoSecondario" testID="nessun-account">
            {`Nessuno con l’app per «${cercato}». Deve prima registrarsi.`}
          </TestoVivo>
        ) : lettura.isError ? (
          <ErroreSezione onRiprova={() => void lettura.refetch()} testID="cerca-errore" />
        ) : (
          <GruppoSkeleton etichetta="Ricerca in corso" style={{ gap: tema.spazio.xs }}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
            ))}
          </GruppoSkeleton>
        )}
        {mostrati && mostrati.length > massimoTrovati ? (
          <Testo stile="secondario">Ce ne sono altri: scrivi anche il cognome o il telefono.</Testo>
        ) : null}
      </View>
    </View>
  );
}

function Conferma({
  scheda,
  account: idAccount,
  attiva,
  fuso,
  errore,
  inCorso,
  riletta,
  cambiabile,
  incerto,
  onConferma,
  onCambia,
  onSovrapposto,
}: {
  scheda: SchedaCliente;
  account: string;
  attiva: boolean;
  fuso: string;
  errore: Errore | null;
  inCorso: boolean;
  /** La scheda sullo schermo viene dal server, non da una lettura di prima. */
  riletta: boolean;
  cambiabile: boolean;
  /** Per questo account c'è già stato un tentativo senza risposta. */
  incerto: boolean;
  onConferma: (account: SchedaCliente) => void;
  onCambia: () => void;
  onSovrapposto: (s: Sovrapposto) => void;
}) {
  const lettura = useSchedaCliente(idAccount, { attiva });
  const soloLettura = useSoloLettura();
  const attesaLunga = useAttesaLunga(inCorso);
  const testoGrande = useInColonna();
  // Due nomi affiancati: su un telefono piccolo "Massimiliano" si spezzava.
  const inColonna = useFinestraPiccola() || testoGrande;
  const account = lettura.data;
  const sparito = lettura.isError && erroreDelSalone(lettura.error).codice === 'non_trovato';

  if (sparito) {
    return (
      <View style={{ gap: tema.spazio.m }} testID="account-sparito">
        <Titolo livello="m">Non lo trovo.</Titolo>
        <Testo colore="testoSecondario">Questo account non c’è più. Non è cambiato niente.</Testo>
        <Pulsante titolo="Scegli un altro" onPress={onCambia} />
      </View>
    );
  }
  // I timbri che si perdono si leggono prima di confermare: devono essere quelli di adesso, non
  // quelli di quando si era aperta la scheda. Dopo un tentativo senza risposta resta il suo messaggio.
  const aggiornato = riletta && lettura.isFetchedAfterMount && !lettura.isError;
  if (!account || (!aggiornato && !inCorso && !incerto && !errore)) {
    return lettura.isError ? (
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="account-errore" />
    ) : (
      <SchedaClienteSkeleton />
    );
  }

  const adesso = adessoServer();
  return (
    <View style={{ gap: tema.spazio.l }} testID="conferma-collega">
      <Titolo livello="m">È la stessa persona?</Titolo>
      <View style={{ flexDirection: inColonna ? 'column' : 'row', gap: tema.spazio.xs }}>
        <Persona cliente={scheda} etichetta="Senza app" testID="collega-da" />
        <Persona cliente={account} etichetta="Nell’app" testID="collega-a" />
      </View>
      <Testo testID="anteprima-collega">
        {`Appuntamenti, timbri e sconti passano sull’account di ${nomeIntero(account)}. ${anteprimaCollega(scheda.carta, account.carta)}`}
      </Testo>
      <AvvisoInLinea tipo="informazione">
        Non si può annullare. Fallo solo con la persona davanti: il telefono uguale da solo non
        basta. Un appuntamento passato alla stessa ora di un altro resta senza cliente.
      </AvvisoInLinea>
      {errore ? <AvvisoInLinea>{errore.testo}</AvvisoInLinea> : null}
      {attesaLunga ? <AvvisoAttesaLunga /> : null}
      {errore && errore.sovrapposti.length > 0 ? (
        <GruppoRighe>
          {errore.sovrapposti.map((s, i) => (
            <RigaDiElenco
              key={s.id}
              titolo={quandoScheda(s.inizio, fuso, adesso, true)}
              sottotitolo={s.cosaFare === 'presenza' ? 'Segna se è venuto' : 'Apri e sposta'}
              separatore={i < errore.sovrapposti.length - 1}
              onPress={() => onSovrapposto(s)}
              testID={`sovrapposto-${s.id}`}
            />
          ))}
        </GruppoRighe>
      ) : null}
      {soloLettura && !errore ? (
        <AvvisoInLinea tipo="informazione">Senza rete non si può collegare.</AvvisoInLinea>
      ) : null}
      <View style={{ gap: tema.spazio.s }}>
        <Pulsante
          titolo="Sì, collega"
          onPress={() => onConferma(account)}
          inCaricamento={inCorso}
          disattivato={soloLettura && !errore}
          testID="collega"
        />
        <Pulsante
          titolo="Scegli un altro"
          variante="secondario"
          onPress={onCambia}
          disattivato={inCorso || !cambiabile}
          testID="scegli-altro"
        />
      </View>
    </View>
  );
}

/** Una delle due persone da confrontare: nome, cifre del telefono, tagli e carta. */
function Persona({
  cliente,
  etichetta,
  testID,
}: {
  cliente: SchedaCliente;
  etichetta: string;
  testID: string;
}) {
  const inColonna = useInColonna();
  return (
    <View
      testID={testID}
      style={{
        ...(inColonna ? null : { flex: 1 }),
        minWidth: 0,
        gap: tema.spazio.xxs,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.card,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <Testo stile="secondario">{etichetta}</Testo>
      <Testo stile="riga">{nomeIntero(cliente)}</Testo>
      <Testo stile="secondario">
        {cliente.telefonoFinale
          ? `Telefono che finisce con ${cliente.telefonoFinale}`
          : 'Senza telefono'}
      </Testo>
      <Testo stile="secondario">
        {cliente.tagli === 1 ? '1 taglio' : `${cliente.tagli} tagli`}
      </Testo>
      <Testo stile="secondario">
        {!cliente.carta
          ? 'Senza carta fedeltà'
          : cliente.carta.pronti.length > 0
            ? 'Carta piena'
            : `Timbri: ${testoCarta(cliente.carta)}`}
      </Testo>
    </View>
  );
}

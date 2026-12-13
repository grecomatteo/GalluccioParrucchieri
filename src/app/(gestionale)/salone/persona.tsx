// Dare, cambiare o togliere l'accesso di una persona (T3-13). Senza `utente` è una persona nuova:
// si scrive la sua email esatta (il server non suggerisce indirizzi). Con `utente` l'email è
// fissa e si cambia il ruolo o si toglie l'accesso. Ruoli: barbiere con la sua scheda, oppure
// proprietario, anche barbiere con la scheda (Luigi). L'ultimo proprietario non si toglie né si
// trasforma in barbiere: lo dice il database (`ultimo_proprietario`) e qui si spiega cosa fare.
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { ErroreSezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  erroreAccessi,
  useAccessi,
  useAggiungiStaff,
  useSoloLettura,
  useTogliStaff,
  type DatiAccessi,
  type PersonaStaff,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

const inizioAccessi = '/salone/accessi';

export default function PersonaStaffPagina() {
  const { utente } = useLocalSearchParams<{ utente?: string }>();
  return (
    <>
      <TitoloPagina titolo={utente ? 'Accesso di una persona' : 'Aggiungi una persona'} />
      <SoloProprietario>
        <Carica utente={typeof utente === 'string' && utente ? utente : null} />
      </SoloProprietario>
    </>
  );
}

function Carica({ utente }: { utente: string | null }) {
  const accessi = useAccessi();
  const spazio = useSpazioSottoIlMenu();
  if (accessi.data === undefined) {
    return (
      <SchermataModulo spazioInFondo={spazio}>
        {accessi.isError ? (
          <ErroreSezione onRiprova={() => void accessi.refetch()} testID="errore-accessi" />
        ) : (
          <GruppoSkeleton etichetta="Caricamento della persona">
            <View style={{ gap: tema.spazio.m }} testID="attesa-persona">
              <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} altezza={tema.misura.campo} raggio="controllo" />
              ))}
            </View>
          </GruppoSkeleton>
        )}
      </SchermataModulo>
    );
  }
  const persona = utente ? accessi.data.persone.find((p) => p.utenteId === utente) : undefined;
  if (utente && !persona) {
    // Tolta nel frattempo (da un altro proprietario) o indirizzo sbagliato.
    return (
      <SchermataModulo spazioInFondo={spazio}>
        <Titolo livello="m">Nessun accesso.</Titolo>
        <Testo colore="testoSecondario">Questa persona non ha più un accesso al gestionale.</Testo>
        <Pulsante
          titolo="Torna a Chi può entrare"
          variante="secondario"
          onPress={() => router.replace(inizioAccessi)}
        />
      </SchermataModulo>
    );
  }
  return <Modulo dati={accessi.data} persona={persona ?? null} />;
}

type Ruolo = 'barbiere' | 'proprietario';

function Modulo({ dati, persona }: { dati: DatiAccessi; persona: PersonaStaff | null }) {
  const io = useSessione().sessione?.user.id ?? null;
  const [email, setEmail] = useState('');
  const [ruolo, setRuolo] = useState<Ruolo>(persona?.proprietario ? 'proprietario' : 'barbiere');
  const [ancheBarbiere, setAncheBarbiere] = useState(Boolean(persona?.barbiereId));
  const [scheda, setScheda] = useState<string | null>(persona?.barbiereId ?? null);
  const [errori, setErrori] = useState<{ email?: string; scheda?: string }>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [conferma, setConferma] = useState(false);
  const aggiungi = useAggiungiStaff();
  const togli = useTogliStaff();
  const soloLettura = useSoloLettura();
  const navigazione = useNavigation();
  // "Salva" e "Togli" si bloccano subito: un doppio tocco non manda due richieste.
  const occupato = useRef(false);
  const campoEmail = useRef<RiferimentoCampo>(null);

  const serveScheda = ruolo === 'barbiere' || ancheBarbiere;
  const sonoIo = persona !== null && persona.utenteId === io;
  // Chi usa ogni scheda adesso: una scheda collegata a un altro non si sceglie.
  const collegata = new Map(
    dati.persone
      .filter((p) => p.barbiereId && p.utenteId !== persona?.utenteId)
      .map((p) => [p.barbiereId as string, p]),
  );

  function tornaAllElenco() {
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(inizioAccessi);
  }

  async function salva() {
    if (occupato.current) return;
    setAvviso(null);
    const nuovi: typeof errori = {};
    if (!persona && !email.trim()) nuovi.email = 'Scrivi l’email della persona.';
    if (serveScheda && !scheda) nuovi.scheda = 'Scegli la scheda del barbiere.';
    setErrori(nuovi);
    if (nuovi.email) {
      campoEmail.current?.focus();
      return;
    }
    if (nuovi.scheda) return;
    occupato.current = true;
    try {
      await aggiungi.mutateAsync({
        email: persona ? persona.email : email,
        proprietario: ruolo === 'proprietario',
        barbiereId: serveScheda ? scheda : null,
      });
      tornaAllElenco();
    } catch (errore) {
      const e = erroreAccessi(errore);
      const testo = e.testo ? `${e.titolo} ${e.testo}` : e.titolo;
      if (e.campo === 'email' && !persona) {
        setErrori({ email: testo });
        campoEmail.current?.focus();
      } else if (e.campo === 'scheda') setErrori({ scheda: testo });
      else setAvviso(testo);
    } finally {
      occupato.current = false;
    }
  }

  async function togliAccesso() {
    if (occupato.current || !persona) return;
    occupato.current = true;
    try {
      await togli.mutateAsync(persona.utenteId);
      setConferma(false);
      // Chi toglie il proprio accesso esce dal gestionale: la guardia lo porta alla Home appena il
      // ruolo si rilegge. Gli altri tornano all'elenco.
      if (!sonoIo) tornaAllElenco();
    } catch (errore) {
      setConferma(false);
      const e = erroreAccessi(errore);
      setAvviso(e.testo ? `${e.titolo} ${e.testo}` : e.titolo);
    } finally {
      occupato.current = false;
    }
  }

  const titolo = persona ? `${persona.nome}.` : 'Aggiungi una persona.';
  return (
    <SchermataModulo
      spazioInFondo={useSpazioSottoIlMenu()}
      piede={
        <Pulsante
          titolo={persona ? 'Salva' : 'Dai l’accesso'}
          onPress={() => void salva()}
          inCaricamento={aggiungi.isPending}
          disattivato={soloLettura || togli.isPending}
          testID="salva-accesso"
        />
      }
    >
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">{titolo}</Titolo>
        {persona ? <Testo colore="testoSecondario">{persona.email}</Testo> : null}
      </View>

      {persona ? null : (
        <Campo
          ref={campoEmail}
          etichetta="Email"
          icona="email"
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            if (errori.email) setErrori((e) => ({ ...e, email: undefined }));
          }}
          errore={errori.email}
          aiuto="La stessa con cui si è registrato nell’app, scritta per intero."
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          returnKeyType="done"
          onSubmitEditing={() => void salva()}
        />
      )}

      <GruppoScelte nome="Ruolo" style={{ gap: tema.spazio.s }}>
        <Etichetta>Ruolo</Etichetta>
        <RigaSelezionabile
          titolo="Barbiere"
          sottotitolo="L’agenda di tutti, i suoi appuntamenti, i clienti. Niente prezzi né impostazioni."
          selezionata={ruolo === 'barbiere'}
          onPress={() => setRuolo('barbiere')}
          testID="ruolo-barbiere"
        />
        <RigaSelezionabile
          titolo="Proprietario"
          sottotitolo="Tutto il gestionale, compresi servizi, orari, regole e chi può entrare."
          selezionata={ruolo === 'proprietario'}
          onPress={() => setRuolo('proprietario')}
          testID="ruolo-proprietario"
        />
      </GruppoScelte>

      {ruolo === 'proprietario' ? (
        <Interruttore
          etichetta="È anche barbiere"
          descrizione="Ha la sua colonna in agenda e i suoi clienti"
          acceso={ancheBarbiere}
          onCambia={setAncheBarbiere}
          testID="anche-barbiere"
        />
      ) : null}

      {serveScheda ? (
        <View style={{ gap: tema.spazio.s }}>
          <GruppoScelte nome="Scheda del barbiere" style={{ gap: tema.spazio.s }}>
            <Etichetta>Scheda del barbiere</Etichetta>
            {dati.schede.map((s) => {
              const altro = collegata.get(s.id);
              return (
                <RigaSelezionabile
                  key={s.id}
                  titolo={s.nome}
                  selezionata={scheda === s.id}
                  nota={altro ? `Collegata a ${altro.nome}` : undefined}
                  onPress={() => {
                    if (altro) {
                      router.push({
                        pathname: '/salone/persona',
                        params: { utente: altro.utenteId },
                      });
                      return;
                    }
                    setScheda(s.id);
                    if (errori.scheda) setErrori((e) => ({ ...e, scheda: undefined }));
                  }}
                  testID={`scheda-${s.id}`}
                />
              );
            })}
          </GruppoScelte>
          {dati.schede.length === 0 ? (
            <AvvisoInLinea tipo="informazione">
              Non c’è ancora nessuna scheda di barbiere attiva: prima creala in Barbieri.
            </AvvisoInLinea>
          ) : dati.schede.every((s) => collegata.has(s.id)) ? (
            <AvvisoInLinea tipo="informazione">
              Tutte le schede sono già collegate: per un barbiere nuovo, prima crea la sua scheda in
              Barbieri.
            </AvvisoInLinea>
          ) : null}
          {errori.scheda ? <AvvisoInLinea>{errori.scheda}</AvvisoInLinea> : null}
        </View>
      ) : null}

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete gli accessi si possono solo guardare. Riprova quando torna la connessione.
        </AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}

      {persona ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Pulsante
            titolo={sonoIo ? 'Togli il mio accesso' : 'Togli l’accesso'}
            variante="pericolo"
            disattivato={soloLettura || aggiungi.isPending}
            onPress={() => setConferma(true)}
            testID="togli-accesso"
          />
        </View>
      ) : null}

      {persona ? (
        <PannelloDalBasso
          visibile={conferma}
          onChiudi={() => !togli.isPending && setConferma(false)}
          chiudibile={!togli.isPending}
          titolo={sonoIo ? 'Togliere il tuo accesso?' : `Togliere l’accesso a ${persona.nome}?`}
        >
          <View style={{ gap: tema.spazio.m }}>
            <Testo colore="testoSecondario">
              {sonoIo
                ? 'Esci subito dal gestionale. Il tuo account resta, come cliente.'
                : 'Non vedrà più il gestionale da adesso. Il suo account resta, come cliente, con i suoi appuntamenti.'}
            </Testo>
            <Pulsante
              titolo="Sì, togli l’accesso"
              variante="pericolo"
              inCaricamento={togli.isPending}
              onPress={() => void togliAccesso()}
            />
            <Pulsante
              titolo="No, lascialo"
              variante="secondario"
              disattivato={togli.isPending}
              onPress={() => setConferma(false)}
            />
          </View>
        </PannelloDalBasso>
      ) : null}
    </SchermataModulo>
  );
}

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
import { ErroreCampo } from '@/components/errore-campo';
import { ErroreSezione } from '@/components/errore-sezione';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Interruttore } from '@/components/interruttore';
import { Intestazione } from '@/components/intestazione';
import { EsitoPagina } from '@/components/intestazione/esito';
import { SchermataModulo } from '@/components/modulo';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { Sezione } from '@/components/sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  erroreAccessi,
  useAccessi,
  descrizioneCodice,
  useAggiungiStaff,
  useAzzeraCodice,
  useSoloLettura,
  useTogliStaff,
  type DatiAccessi,
  type PersonaStaff,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati, useSalone } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { conPunto } from '@/lib/testi-comuni';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

const inizioAccessi = '/salone/accessi';

export default function PersonaStaffPagina() {
  const { utente } = useLocalSearchParams<{ utente?: string }>();
  return (
    <>
      <TitoloPagina titolo={utente ? 'Accesso di una persona' : 'Nuova persona'} />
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
        <EsitoPagina
          titolo="Nessun accesso."
          azione={{
            titolo: 'Torna a Chi può entrare',
            onPress: () => router.replace(inizioAccessi),
          }}
        >
          Questa persona non ha più un accesso al gestionale.
        </EsitoPagina>
      </SchermataModulo>
    );
  }
  // La chiave rifà il modulo da capo se la pagina passa a un'altra persona.
  return (
    <Modulo
      key={persona?.utenteId ?? 'nuova'}
      dati={accessi.data}
      persona={persona ?? null}
      rileggi={async () => (await accessi.refetch()).data}
    />
  );
}

type Ruolo = 'barbiere' | 'proprietario';
type CambioDaConfermare = 'lascio-proprietario' | 'nuovo-proprietario';

function Modulo({
  dati,
  persona,
  rileggi,
}: {
  dati: DatiAccessi;
  persona: PersonaStaff | null;
  /** L'elenco di adesso dal database, per accorgersi di un altro proprietario che ha cambiato. */
  rileggi: () => Promise<DatiAccessi | undefined>;
}) {
  const io = useSessione().sessione?.user.id ?? null;
  const [email, setEmail] = useState('');
  const [ruolo, setRuolo] = useState<Ruolo>(persona?.proprietario ? 'proprietario' : 'barbiere');
  const [ancheBarbiere, setAncheBarbiere] = useState(Boolean(persona?.barbiereId));
  const [scheda, setScheda] = useState<string | null>(persona?.barbiereId ?? null);
  const [errori, setErrori] = useState<{ email?: string; scheda?: string }>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [cambiatoDaAltri, setCambiatoDaAltri] = useState(false);
  const [conferma, setConferma] = useState(false);
  // Un cambio che dà o toglie tutto il gestionale si conferma prima di partire.
  const [confermaRuolo, setConfermaRuolo] = useState<CambioDaConfermare | null>(null);
  const aggiungi = useAggiungiStaff();
  const togli = useTogliStaff();
  const azzera = useAzzeraCodice();
  const fuso = useSalone().data?.fuso;
  const [telefonoPerso, setTelefonoPerso] = useState(false);
  const [azzerato, setAzzerato] = useState(false);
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

  async function cambiatoNelFrattempo(prima: PersonaStaff): Promise<boolean> {
    let ora: PersonaStaff | undefined;
    try {
      ora = (await rileggi())?.persone.find((p) => p.utenteId === prima.utenteId);
    } catch {
      return false; // senza lettura decide il database, come prima
    }
    // Tolta nel frattempo: la pagina lo dice da sola appena l'elenco riletto arriva.
    if (!ora) return true;
    if (ora.proprietario === prima.proprietario && ora.barbiereId === prima.barbiereId)
      return false;
    setRuolo(ora.proprietario ? 'proprietario' : 'barbiere');
    setAncheBarbiere(Boolean(ora.barbiereId));
    setScheda(ora.barbiereId);
    setErrori({});
    setConfermaRuolo(null);
    setCambiatoDaAltri(true);
    return true;
  }

  function tornaAllElenco() {
    if (!navigazione.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(inizioAccessi);
  }

  /** Diventare proprietario o smettere di esserlo da soli: cambi da confermare. */
  function cambioDaConfermare(): CambioDaConfermare | null {
    if (sonoIo && persona?.proprietario && ruolo === 'barbiere') return 'lascio-proprietario';
    if (ruolo === 'proprietario' && !persona?.proprietario) return 'nuovo-proprietario';
    return null;
  }

  async function salva(confermato = false) {
    if (occupato.current) return;
    setAvviso(null);
    setCambiatoDaAltri(false);
    const nuovi: typeof errori = {};
    if (!persona && !email.trim()) nuovi.email = 'Scrivi l’email della persona.';
    if (serveScheda && !scheda) nuovi.scheda = 'Scegli la scheda del barbiere.';
    setErrori(nuovi);
    if (nuovi.email) {
      campoEmail.current?.focus();
      return;
    }
    if (nuovi.scheda) return;
    if (!confermato) {
      const cambio = cambioDaConfermare();
      if (cambio) {
        setConfermaRuolo(cambio);
        return;
      }
    }
    occupato.current = true;
    try {
      // Due proprietari sulla stessa persona: prima di scrivere si rilegge, e se nel frattempo
      // l'accesso è cambiato il modulo mostra quello di adesso invece di sovrascriverlo.
      if (persona && (await cambiatoNelFrattempo(persona))) return;
      await aggiungi.mutateAsync({
        email: persona ? persona.email : email,
        proprietario: ruolo === 'proprietario',
        barbiereId: serveScheda ? scheda : null,
      });
      setConfermaRuolo(null);
      tornaAllElenco();
    } catch (errore) {
      setConfermaRuolo(null);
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

  async function azzeraAccesso() {
    // Anche mentre il pannello si chiude: un secondo tocco non ripete.
    if (occupato.current || !persona || !telefonoPerso) return;
    occupato.current = true;
    setAvviso(null);
    try {
      await azzera.mutateAsync(persona.utenteId);
      setAzzerato(true);
    } catch (errore) {
      const e = erroreAccessi(errore);
      setAvviso(e.testo ? `${e.titolo} ${e.testo}` : e.titolo);
    } finally {
      setTelefonoPerso(false);
      occupato.current = false;
    }
  }

  const titolo = persona ? conPunto(persona.nome) : 'Nuova persona.';
  return (
    <SchermataModulo
      spazioInFondo={useSpazioSottoIlMenu()}
      messaggio={
        cambiatoDaAltri || avviso || azzerato ? (
          <>
            {cambiatoDaAltri ? (
              <AvvisoInLinea tipo="informazione">
                Qualcuno ha appena cambiato questo accesso. Ti mostriamo com’è adesso: controlla e,
                se serve, salva di nuovo.
              </AvvisoInLinea>
            ) : null}
            {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
            {azzerato && persona ? (
              <AvvisoInLinea tipo="informazione">
                {`Fatto: ${persona.nome} è fuori da ogni telefono. Rientra da “Password dimenticata” e collega il telefono nuovo.`}
              </AvvisoInLinea>
            ) : null}
          </>
        ) : null
      }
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
      <Intestazione titolo={titolo}>
        {persona ? (
          <View>
            <Testo colore="testoSecondario">{persona.email}</Testo>
            <Testo colore="testoSecondario">{descrizioneCodice(persona, fuso)}</Testo>
          </View>
        ) : null}
      </Intestazione>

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

      <Sezione misura="gruppo" titolo="Ruolo">
        <GruppoScelte nome="Ruolo" style={{ gap: tema.spazio.s }}>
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
      </Sezione>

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
          <Sezione misura="gruppo" titolo="Scheda del barbiere">
            <GruppoScelte nome="Scheda del barbiere" style={{ gap: tema.spazio.s }}>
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
          </Sezione>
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
          {errori.scheda ? <ErroreCampo>{errori.scheda}</ErroreCampo> : null}
        </View>
      ) : null}

      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete gli accessi si possono solo guardare. Riprova quando torna la connessione.
        </AvvisoInLinea>
      ) : null}
      {persona ? (
        <View style={{ gap: tema.spazio.xs }}>
          {/* Per un proprietario lo fa chi gestisce il server: lo dice il database (0103). */}
          {!persona.proprietario && !sonoIo ? (
            <Pulsante
              titolo="Ha perso il telefono"
              variante="secondario"
              disattivato={soloLettura || aggiungi.isPending || togli.isPending}
              onPress={() => setTelefonoPerso(true)}
              testID="telefono-perso"
            />
          ) : null}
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
              titolo="Lascia com’è"
              variante="secondario"
              disattivato={togli.isPending}
              onPress={() => setConferma(false)}
            />
          </View>
        </PannelloDalBasso>
      ) : null}

      <PannelloDalBasso
        visibile={telefonoPerso}
        onChiudi={() => !azzera.isPending && setTelefonoPerso(false)}
        chiudibile={!azzera.isPending}
        titolo={`${persona?.nome ?? ''} ha perso il telefono?`}
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            Esce subito da tutti i telefoni e la sua password non vale più. Rientra da “Password
            dimenticata”, poi collega il telefono nuovo. Appuntamenti e agenda restano come sono.
          </Testo>
          <Testo colore="testoSecondario">
            Se sul telefono perso c’è anche la sua email aperta, prima chiama chi gestisce l’app:
            chi lo trova potrebbe rifare la password.
          </Testo>
          <Pulsante
            titolo="Sì, fallo uscire"
            variante="pericolo"
            inCaricamento={azzera.isPending}
            onPress={() => void azzeraAccesso()}
            testID="conferma-telefono-perso"
          />
          <Pulsante
            titolo="Lascia com’è"
            variante="secondario"
            disattivato={azzera.isPending}
            onPress={() => setTelefonoPerso(false)}
          />
        </View>
      </PannelloDalBasso>

      <PannelloDalBasso
        visibile={confermaRuolo !== null}
        onChiudi={() => !aggiungi.isPending && setConfermaRuolo(null)}
        chiudibile={!aggiungi.isPending}
        titolo={
          confermaRuolo === 'lascio-proprietario'
            ? 'Smettere di essere proprietario?'
            : `${persona ? persona.nome : 'Questa persona'} diventa proprietario?`
        }
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            {confermaRuolo === 'lascio-proprietario'
              ? 'Perdi subito servizi, prezzi, regole e Chi può entrare. Solo un altro proprietario può ridarti il ruolo.'
              : 'Potrà cambiare servizi, prezzi, orari e regole, vedere le email dello staff e dare o togliere l’accesso a chiunque, anche a te.'}
          </Testo>
          <Pulsante
            titolo={
              confermaRuolo === 'lascio-proprietario'
                ? 'Sì, divento solo barbiere'
                : 'Sì, dai il ruolo di proprietario'
            }
            inCaricamento={aggiungi.isPending}
            onPress={() => void salva(true)}
            testID="conferma-ruolo"
          />
          <Pulsante
            titolo="Lascia com’è"
            variante="secondario"
            disattivato={aggiungi.isPending}
            onPress={() => setConfermaRuolo(null)}
          />
        </View>
      </PannelloDalBasso>
    </SchermataModulo>
  );
}

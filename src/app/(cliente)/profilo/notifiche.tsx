// "Notifiche" del profilo (schermata 18 delle anteprime): i due promemoria (si spengono), gli avvisi
// sull'appuntamento (arrivano sempre: T2-11), lo stato del permesso del telefono con il
// collegamento alle impostazioni, "Offerte e sorprese" (dal profilo, stesso comportamento).
// Sul sito niente notifiche push (T2-03): una nota dice dove arrivano i messaggi.
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { ErroreSezione, Sezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { InterruttoreConsenso } from '@/components/profilo/consenso';
import { Pulsante } from '@/components/pulsante';
import { RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { useStatoPermesso } from '@/lib/notifiche/permesso';
import {
  testoGiornoPrima,
  titoloPrimaDellInizio,
  useOrePromemoria,
  type CampoPromemoria,
} from '@/lib/notifiche/preferenze';
import { chiediPermesso, registraTelefono } from '@/lib/notifiche/telefono';
import { chiaviProfilo, useProfilo, type Profilo } from '@/lib/profilo';
import { cambiaPromemoria, profiloNonTrovato } from '@/lib/profilo/azioni';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NotificheProfilo() {
  return (
    <>
      <TitoloPagina titolo="Notifiche" />
      <RichiedeAccesso scheda="profilo" attesa={<NotificheSkeleton />}>
        <Contenuto />
      </RichiedeAccesso>
    </>
  );
}

const campoDi = {
  giorno: 'promemoria_giorno_prima',
  ora: 'promemoria_ora_prima',
} as const satisfies Record<string, CampoPromemoria>;

function Contenuto() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? '';
  const email = sessione?.user.email ?? '';
  const profilo = useProfilo();
  const ore = useOrePromemoria();
  const sulSito = Platform.OS === 'web';

  // Con i dati già in memoria una rilettura fallita non toglie la schermata.
  if (profilo.isError && profilo.data === undefined) {
    return (
      <ColonnaCliente tipo="lettura">
        <ErroreSezione onRiprova={() => void profilo.refetch()} testID="errore-notifiche" />
      </ColonnaCliente>
    );
  }
  if (profilo.data === undefined) return <NotificheSkeleton />;
  const dati = profilo.data;

  return (
    <ColonnaCliente tipo="lettura" testID="notifiche-profilo">
      <Titolo livello="l">Notifiche.</Titolo>
      {sulSito ? (
        <AvvisoInLinea tipo="informazione">
          Sul sito non arrivano notifiche: i promemoria arrivano solo sull’app del telefono. Se non
          la usi, conferme e cambi ti arrivano per email.
        </AvvisoInLinea>
      ) : (
        <StatoDelTelefono />
      )}

      {dati === null ? <AvvisoInLinea>{profiloNonTrovato}</AvvisoInLinea> : null}
      {dati ? (
        <Sezione titolo="Promemoria">
          {ore.data || ore.isError ? (
            // Senza le ore del salone (errore di rete) i promemoria si scelgono lo stesso.
            <Promemoria
              idUtente={idUtente}
              dati={dati}
              descrizioneGiorno={ore.data ? testoGiornoPrima(ore.data) : 'Sul telefono'}
              titoloOra={ore.data ? titoloPrimaDellInizio(ore.data.minutiPrima) : 'Poco prima'}
            />
          ) : (
            <GruppoSkeleton etichetta="Caricamento dei promemoria">
              <View style={{ gap: tema.spazio.s }}>
                {[0, 1].map((i) => (
                  <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
                ))}
              </View>
            </GruppoSkeleton>
          )}
        </Sezione>
      ) : null}

      <Sezione titolo="Avvisi sul tuo appuntamento">
        <View>
          <RigaDiElenco
            titolo="Conferme, cambi e annullamenti"
            sottotitolo="Anche quando il salone sposta o annulla"
            valore="Sempre"
          />
          <RigaDiElenco
            titolo="Per email"
            sottotitolo={
              email
                ? `A ${email}, se il salone cambia qualcosa o se nessun tuo telefono riceve le notifiche`
                : 'Se il salone cambia qualcosa o se nessun tuo telefono riceve le notifiche'
            }
            separatore={false}
          />
        </View>
      </Sezione>

      {dati ? (
        <Sezione titolo="Dal salone">
          <InterruttoreConsenso idUtente={idUtente} dati={dati} />
        </Sezione>
      ) : null}

      <Testo stile="secondario">
        Gli avvisi sul tuo appuntamento arrivano sempre: servono a non farti venire a vuoto.
      </Testo>
    </ColonnaCliente>
  );
}

/** Lo stato del permesso del telefono: niente se è dato, altrimenti cosa succede e cosa fare. */
function StatoDelTelefono() {
  const { stato, aggiorna } = useStatoPermesso();
  const [chiedendo, setChiedendo] = useState(false);
  const [nonRegistrato, setNonRegistrato] = useState(false);
  const occupato = useRef(false);

  async function attiva() {
    if (occupato.current) return;
    occupato.current = true;
    setChiedendo(true);
    setNonRegistrato(false);
    const nuovo = await chiediPermesso();
    // Si aspetta la registrazione: "attive" deve voler dire che il server conosce il telefono.
    if (nuovo === 'concesso') {
      const esito = await registraTelefono(supabase());
      setNonRegistrato(esito !== 'registrato');
    }
    aggiorna(nuovo);
    setChiedendo(false);
    occupato.current = false;
  }

  if (stato === 'concesso' && nonRegistrato) {
    return (
      <AvvisoInLinea>
        Permesso dato, ma non riesco a registrare il telefono: riprovo quando riapri l’app.
      </AvvisoInLinea>
    );
  }
  if (stato === undefined || stato === 'concesso') return null;
  if (stato === 'da_chiedere') {
    return (
      <View style={{ gap: tema.spazio.s }} testID="permesso-da-chiedere">
        <Testo colore="testoSecondario">
          Le notifiche non sono attive: senza, i promemoria non arrivano.
        </Testo>
        <Pulsante
          titolo="Attiva le notifiche"
          variante="secondario"
          inCaricamento={chiedendo}
          onPress={() => void attiva()}
          testID="attiva-notifiche"
        />
      </View>
    );
  }
  return (
    <View style={{ gap: tema.spazio.xs }} testID="permesso-negato">
      <AvvisoInLinea tipo="informazione">
        Le notifiche sono spente nelle impostazioni del telefono: qui i promemoria non arrivano. Se
        nessun tuo telefono le riceve, conferme e cambi ti arrivano per email.
      </AvvisoInLinea>
      <AzioneTesto
        titolo="Apri Impostazioni"
        onPress={() => void Linking.openSettings().catch(() => undefined)}
        testID="apri-impostazioni"
      />
    </View>
  );
}

function Promemoria({
  idUtente,
  dati,
  descrizioneGiorno,
  titoloOra,
}: {
  idUtente: string;
  dati: Profilo;
  descrizioneGiorno: string;
  titoloOra: string;
}) {
  const client = useQueryClient();
  const [inCorso, setInCorso] = useState<CampoPromemoria | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  // Un salvataggio alla volta: due tocchi veloci (anche sui due interruttori) non si accavallano.
  const occupato = useRef(false);

  async function cambia(campo: CampoPromemoria, acceso: boolean) {
    if (occupato.current) return;
    occupato.current = true;
    setAvviso(null);
    setInCorso(campo);
    const esito = await cambiaPromemoria(supabase(), idUtente, campo, acceso);
    if (esito.ok) {
      client.setQueryData<Profilo | null>(chiaviProfilo.profilo(idUtente), (vecchio) =>
        vecchio
          ? {
              ...vecchio,
              ...(campo === campoDi.giorno
                ? { promemoriaGiornoPrima: esito.acceso }
                : { promemoriaOraPrima: esito.acceso }),
            }
          : vecchio,
      );
      void client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    } else setAvviso(esito.messaggio);
    setInCorso(null);
    occupato.current = false;
  }

  return (
    <View>
      <Interruttore
        testID="promemoria-giorno-prima"
        etichetta="Il giorno prima"
        descrizione={descrizioneGiorno}
        acceso={dati.promemoriaGiornoPrima}
        onCambia={(acceso) => void cambia(campoDi.giorno, acceso)}
        disattivato={inCorso !== null}
      />
      <Interruttore
        testID="promemoria-ora-prima"
        etichetta={titoloOra}
        descrizione="Sul telefono"
        acceso={dati.promemoriaOraPrima}
        onCambia={(acceso) => void cambia(campoDi.ora, acceso)}
        disattivato={inCorso !== null}
      />
      {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
    </View>
  );
}

function NotificheSkeleton() {
  return (
    <ColonnaCliente tipo="lettura">
      <GruppoSkeleton etichetta="Caricamento delle notifiche">
        <View style={{ gap: tema.spazio.s }}>
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </ColonnaCliente>
  );
}

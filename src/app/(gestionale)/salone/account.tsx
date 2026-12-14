// Il mio account, per lo staff (specifica della tappa 3, "Il mio account"): chi è e con che ruolo,
// scaricare i propri dati, informativa e termini, uscire, eliminare l'account. Un barbiere si
// elimina come un cliente: ruolo e collegamento alla scheda se ne vanno, la scheda e i suoi
// appuntamenti restano al salone (App Store 5.1.1(v), GDPR art. 17). L'ultimo proprietario no: il
// database lo rifiuta (`ultimo_proprietario`) e qui si legge cosa fare.
// Per chi ha una colonna in agenda, gli avvisi sul telefono quando un cliente prenota, sposta o
// disdice con lui (T3-11, migrazione 0034): accesi di partenza, solo notifica, mai email.
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { Sezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { StatoDelTelefono } from '@/components/notifiche/stato-telefono';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { eliminaAccount, type Esito } from '@/lib/accesso/azioni';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import type { CampoAvvisoStaff } from '@/lib/notifiche/preferenze';
import { chiaviProfilo, useProfilo, type Profilo } from '@/lib/profilo';
import {
  chiudiAvvisoHome,
  mostraAvvisoHome,
  testoAccountStaffEliminato,
} from '@/lib/profilo/avviso-home';
import { cambiaPromemoria, esciDalDispositivo } from '@/lib/profilo/azioni';
import { scaricaMieiDati } from '@/lib/profilo/scarica';
import { useRuolo, type Ruolo } from '@/lib/ruolo';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

/** "Proprietario e barbiere" per Luigi, che ha anche la sua colonna in agenda. */
export function nomeRuolo(ruolo: Ruolo): string {
  if (ruolo.proprietario && ruolo.barbiereId) return 'Proprietario e barbiere';
  return ruolo.proprietario ? 'Proprietario' : 'Barbiere';
}

export default function IlMioAccount() {
  const { sessione } = useSessione();
  const email = sessione?.user.email ?? '';
  const profilo = useProfilo();
  const ruolo = useRuolo();

  const [conferma, setConferma] = useState(false);
  const [inCorso, setInCorso] = useState<'esci' | 'elimina' | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [scarico, setScarico] = useState(false);
  const [avvisoScarico, setAvvisoScarico] = useState<string | null>(null);
  // Blocchi contro il doppio tocco: lo stato di React arriva al render dopo, un ref subito.
  const azioneOccupata = useRef(false);
  const scaricoOccupato = useRef(false);

  async function scarica() {
    if (scaricoOccupato.current) return;
    scaricoOccupato.current = true;
    setAvvisoScarico(null);
    setScarico(true);
    const esito = await scaricaMieiDati(supabase());
    scaricoOccupato.current = false;
    setScarico(false);
    if (!esito.ok) setAvvisoScarico(esito.messaggio);
  }

  async function esegui(azione: 'esci' | 'elimina', fai: () => Promise<Esito>) {
    if (azioneOccupata.current) return;
    azioneOccupata.current = true;
    setAvviso(null);
    setInCorso(azione);
    // Prima della risposta: appena l'account non c'è più la guardia del gestionale porta alla Home.
    if (azione === 'elimina') mostraAvvisoHome(testoAccountStaffEliminato);
    const esito = await fai();
    setInCorso(null);
    azioneOccupata.current = false;
    // Se riesce la sessione si chiude e la guardia del gestionale porta alla Home.
    if (esito.ok) return;
    if (azione === 'elimina') chiudiAvvisoHome();
    setConferma(false);
    setAvviso(esito.messaggio);
  }

  const dati = profilo.data;
  const nome = [dati?.nome, dati?.cognome].filter(Boolean).join(' ').trim() || email;

  return (
    <>
      <TitoloPagina titolo="Il mio account" />
      <ColonnaGestionale testID="account-staff">
        {profilo.data === undefined && !profilo.isError ? (
          <GruppoSkeleton etichetta="Caricamento dell'account">
            <View style={{ gap: tema.spazio.m }}>
              <AvatarSkeleton />
              <View style={{ gap: tema.spazio.xs }}>
                <Skeleton larghezza="30%" altezza={tema.spazio.s} />
                <Skeleton larghezza="70%" altezza={tema.spazio.xl} />
              </View>
            </View>
          </GruppoSkeleton>
        ) : (
          // Se il profilo non si legge resta l'email: le azioni sotto funzionano lo stesso.
          // Il nome sta sotto l'avatar, su tutta la larghezza: "Galluccio" con il testo al
          // massimo non sta accanto all'avatar senza spezzarsi.
          <View style={{ gap: tema.spazio.m }}>
            <Avatar nome={nome} selezionato decorativo />
            <View style={{ gap: tema.spazio.xxs }}>
              {ruolo.stato === 'staff' ? <Etichetta>{nomeRuolo(ruolo.ruolo)}</Etichetta> : null}
              <Titolo livello="m">{nome}</Titolo>
              {email && email !== nome ? <Testo colore="testoSecondario">{email}</Testo> : null}
            </View>
          </View>
        )}

        {ruolo.stato === 'staff' && ruolo.ruolo.barbiereId && dati ? (
          <AvvisiStaff idUtente={sessione?.user.id ?? ''} dati={dati} />
        ) : null}

        <GruppoRighe>
          <RigaDiElenco
            titolo="Scarica i miei dati"
            sottotitolo={scarico ? 'Preparo il file…' : 'Un file con i tuoi dati salvati nell’app'}
            icona="scarica"
            onPress={() => void scarica()}
            inCorso={scarico}
            testID="scarica-dati"
          />
          {avvisoScarico ? <AvvisoInLinea>{avvisoScarico}</AvvisoInLinea> : null}
          <RigaDiElenco
            titolo="Informativa privacy"
            icona="documento"
            onPress={() => router.push('/informativa')}
          />
          <RigaDiElenco
            titolo="Termini"
            icona="documento"
            onPress={() => router.push('/termini')}
            separatore={false}
          />
        </GruppoRighe>

        <View style={{ gap: tema.spazio.m, alignItems: 'flex-start' }}>
          <RigaDiElenco
            titolo="Esci"
            sottotitolo={inCorso === 'esci' ? 'Esco…' : undefined}
            inCorso={inCorso !== null}
            icona="esci"
            onPress={() => void esegui('esci', () => esciDalDispositivo(supabase()))}
            separatore={false}
            style={{ alignSelf: 'stretch' }}
          />
          <Pulsante
            titolo="Elimina l'account"
            variante="pericolo"
            onPress={() => setConferma(true)}
            disattivato={inCorso !== null}
          />
          {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
        </View>

        <PannelloDalBasso
          visibile={conferma}
          onChiudi={() => inCorso === null && setConferma(false)}
          titolo="Eliminare l'account?"
        >
          <View style={{ gap: tema.spazio.m }}>
            <Testo colore="testoSecondario">
              Cancelliamo il tuo account e i tuoi dati personali, annulliamo i tuoi appuntamenti
              personali futuri e togliamo il tuo accesso al gestionale. L&apos;agenda del salone
              resta com&apos;è. Non si può tornare indietro.
            </Testo>
            <Pulsante
              titolo="Sì, elimina il mio account"
              variante="pericolo"
              inCaricamento={inCorso === 'elimina'}
              onPress={() => void esegui('elimina', () => eliminaAccount())}
            />
            <Pulsante
              titolo="No, lo tengo"
              variante="secondario"
              disattivato={inCorso !== null}
              onPress={() => setConferma(false)}
            />
          </View>
        </PannelloDalBasso>
      </ColonnaGestionale>
    </>
  );
}

/**
 * "Notifiche" dello staff: lo stato del permesso del telefono e i due avvisi. Sul sito una nota:
 * gli avvisi arrivano solo sull'app. Un salvataggio alla volta, come i promemoria del cliente.
 */
function AvvisiStaff({ idUtente, dati }: { idUtente: string; dati: Profilo }) {
  const client = useQueryClient();
  const [inCorso, setInCorso] = useState<CampoAvvisoStaff | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const occupato = useRef(false);

  async function cambia(campo: CampoAvvisoStaff, acceso: boolean) {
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
              ...(campo === 'avvisi_staff_prenotazioni'
                ? { avvisiStaffPrenotazioni: esito.acceso }
                : { avvisiStaffModifiche: esito.acceso }),
            }
          : vecchio,
      );
      void client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    } else setAvviso(esito.messaggio);
    setInCorso(null);
    occupato.current = false;
  }

  return (
    <Sezione titolo="Notifiche">
      {Platform.OS === 'web' ? (
        <AvvisoInLinea tipo="informazione">
          Sul sito non arrivano notifiche: gli avvisi sui tuoi clienti arrivano sull’app del
          telefono.
        </AvvisoInLinea>
      ) : (
        <StatoDelTelefono
          daChiedere="Le notifiche non sono attive: senza, gli avvisi sui tuoi clienti non arrivano."
          negato="Le notifiche sono spente nelle impostazioni del telefono: qui gli avvisi sui tuoi clienti non arrivano."
        />
      )}
      <View>
        <Interruttore
          testID="avvisi-prenotazioni"
          etichetta="Nuove prenotazioni"
          descrizione="Quando un cliente prenota con te dall’app"
          acceso={dati.avvisiStaffPrenotazioni}
          onCambia={(acceso) => void cambia('avvisi_staff_prenotazioni', acceso)}
          disattivato={inCorso !== null}
        />
        <Interruttore
          testID="avvisi-modifiche"
          etichetta="Spostamenti e disdette"
          descrizione="Quando un cliente sposta o disdice un appuntamento con te"
          acceso={dati.avvisiStaffModifiche}
          onCambia={(acceso) => void cambia('avvisi_staff_modifiche', acceso)}
          disattivato={inCorso !== null}
        />
        {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
      </View>
    </Sezione>
  );
}

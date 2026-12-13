// Il mio account, per lo staff (specifica della tappa 3, "Il mio account"): chi è e con che ruolo,
// scaricare i propri dati, informativa e termini, uscire, eliminare l'account. Un barbiere si
// elimina come un cliente: ruolo e collegamento alla scheda se ne vanno, la scheda e i suoi
// appuntamenti restano al salone (App Store 5.1.1(v), GDPR art. 17). L'ultimo proprietario no: il
// database lo rifiuta (`ultimo_proprietario`) e qui si legge cosa fare.
// Le preferenze delle notifiche dello staff arrivano con la PR 15 della tappa 3.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { eliminaAccount, type Esito } from '@/lib/accesso/azioni';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { testoProssimaVersione } from '@/lib/navigazione/voci-salone';
import { useProfilo } from '@/lib/profilo';
import {
  chiudiAvvisoHome,
  mostraAvvisoHome,
  testoAccountStaffEliminato,
} from '@/lib/profilo/avviso-home';
import { esciDalDispositivo } from '@/lib/profilo/azioni';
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

        <GruppoRighe>
          <RigaDiElenco titolo="Notifiche" sottotitolo={testoProssimaVersione} icona="campanella" />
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

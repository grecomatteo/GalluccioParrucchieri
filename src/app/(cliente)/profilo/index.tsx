// Profilo del cliente: chi è, la data di nascita se manca, i suoi dati, il consenso a offerte e
// sorprese, il salone, scarico dei dati, informativa e termini, uscita ed eliminazione dell'account
// (docs/guida/accesso.md, "Profilo").
import { useQueryClient } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione, Sezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { PannelloDalBasso } from '@/components/pannello';
import { CardCompleanno } from '@/components/profilo/compleanno';
import { SaloneNelProfilo } from '@/components/profilo/salone';
import { Pulsante } from '@/components/pulsante';
import { RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { eliminaAccount, type Esito } from '@/lib/accesso/azioni';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { chiaviProfilo, useProfilo, type Profilo as DatiProfilo } from '@/lib/profilo';
import {
  chiudiAvvisoHome,
  mostraAvvisoHome,
  testoAccountEliminato,
} from '@/lib/profilo/avviso-home';
import { cambiaConsenso, esciDalDispositivo } from '@/lib/profilo/azioni';
import { dimenticaNonOra, nonOraRicordato, ricordaNonOra } from '@/lib/profilo/memoria';
import { scaricaMieiDati } from '@/lib/profilo/scarica';
import { leggiIstante, useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

// Pagina personale: fuori dai motori di ricerca (DESIGN.md, "Pagina pubblica").
export function generateMetadata() {
  return metadatiPrivati;
}

export default function Profilo() {
  return (
    <>
      <TitoloPagina titolo="Profilo" />
      <RichiedeAccesso scheda="profilo" attesa={<ProfiloSkeleton />}>
        <ContenutoProfilo />
      </RichiedeAccesso>
    </>
  );
}

/** "Marco Rossi"; senza nome né cognome l'email, così l'intestazione non è mai vuota. */
export function nomeCompleto(profilo: DatiProfilo | null | undefined, email: string): string {
  const nome = [profilo?.nome, profilo?.cognome].filter(Boolean).join(' ').trim();
  return nome || email;
}

function ContenutoProfilo() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? '';
  const email = sessione?.user.email ?? '';
  const client = useQueryClient();
  const profilo = useProfilo();
  const salone = useSalone();

  const [nonOra, setNonOra] = useState<boolean | null>(null);
  const [consensoInCorso, setConsensoInCorso] = useState(false);
  const [avvisoConsenso, setAvvisoConsenso] = useState<string | null>(null);
  const [conferma, setConferma] = useState(false);
  const [inCorso, setInCorso] = useState<'esci' | 'elimina' | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [scarico, setScarico] = useState<'in-corso' | null>(null);
  const [avvisoScarico, setAvvisoScarico] = useState<string | null>(null);

  useEffect(() => {
    let attivo = true;
    void nonOraRicordato(idUtente).then((v) => attivo && setNonOra(v));
    return () => {
      attivo = false;
    };
  }, [idUtente]);

  // Blocchi contro il doppio tocco: lo stato di React arriva al render dopo, un ref subito.
  const consensoOccupato = useRef(false);
  const azioneOccupata = useRef(false);

  async function cambia(acceso: boolean) {
    if (consensoOccupato.current) return;
    consensoOccupato.current = true;
    setAvvisoConsenso(null);
    setConsensoInCorso(true);
    const esito = await cambiaConsenso(supabase(), idUtente, acceso);
    if (esito.ok) {
      // Il valore salvato dal database, subito: l'interruttore è giusto anche se la rilettura
      // del profilo dopo non riesce.
      client.setQueryData<DatiProfilo | null>(chiaviProfilo.profilo(idUtente), (vecchio) =>
        vecchio
          ? {
              ...vecchio,
              consensoPromozioni: esito.consensoPromozioni,
              consensoPromozioniIl: esito.consensoPromozioniIl,
            }
          : vecchio,
      );
      void client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    } else setAvvisoConsenso(esito.messaggio);
    setConsensoInCorso(false);
    consensoOccupato.current = false;
  }

  const scaricoOccupato = useRef(false);

  async function scarica() {
    if (scaricoOccupato.current) return;
    scaricoOccupato.current = true;
    setAvvisoScarico(null);
    setScarico('in-corso');
    const esito = await scaricaMieiDati(supabase());
    scaricoOccupato.current = false;
    setScarico(null);
    if (!esito.ok) setAvvisoScarico(esito.messaggio);
  }

  async function esegui(azione: 'esci' | 'elimina', fai: () => Promise<Esito>) {
    if (azioneOccupata.current) return;
    azioneOccupata.current = true;
    setAvviso(null);
    setInCorso(azione);
    // L'avviso per la Home va messo prima: appena l'account non c'è più la sessione si chiude e
    // la guardia della scheda porta alla Home, forse prima che l'eliminazione risponda qui.
    if (azione === 'elimina') mostraAvvisoHome(testoAccountEliminato);
    const esito = await fai();
    setInCorso(null);
    azioneOccupata.current = false;
    // Se riesce la sessione si chiude e la guardia della scheda porta alla Home.
    if (esito.ok) {
      if (azione === 'elimina') void dimenticaNonOra(idUtente);
      return;
    }
    if (azione === 'elimina') chiudiAvvisoHome();
    setConferma(false);
    setAvviso(esito.messaggio);
  }

  const dati = profilo.data;
  // La data di nascita serve solo agli auguri, che fanno parte di offerte e sorprese: si chiede
  // solo a chi le ha accese (GDPR, minimizzazione). Chi le accende dopo vede la card in quel momento.
  const mostraCompleanno = dati && dati.consensoPromozioni && !dati.dataNascita && nonOra === false;
  // Il timestamp del database ha i microsecondi, che `new Date()` su Hermes non legge sempre.
  const anno = dati ? (leggiIstante(dati.creatoIl)?.getFullYear() ?? null) : null;

  return (
    <ColonnaCliente tipo="lettura" testID="profilo">
      {profilo.isError ? (
        <ErroreSezione onRiprova={() => void profilo.refetch()} testID="errore-profilo" />
      ) : profilo.data === undefined ? (
        <IntestazioneSkeleton />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}>
          <Avatar nome={nomeCompleto(dati, email)} selezionato decorativo />
          <View style={{ flex: 1, gap: tema.spazio.xxs }}>
            {anno && Number.isFinite(anno) ? <Etichetta>{`Cliente dal ${anno}`}</Etichetta> : null}
            <Titolo livello="m">{nomeCompleto(dati, email)}</Titolo>
            {email ? <Testo colore="testoSecondario">{email}</Testo> : null}
          </View>
        </View>
      )}

      {mostraCompleanno ? (
        <CardCompleanno
          onAggiungi={() => router.push('/profilo/dati')}
          onNonOra={() => {
            setNonOra(true);
            void ricordaNonOra(idUtente);
          }}
        />
      ) : null}

      <View>
        <RigaDiElenco
          titolo="I tuoi appuntamenti"
          sottotitolo="Prossimi e passati"
          icona="data"
          onPress={() => router.push('/appuntamenti')}
        />
        <RigaDiElenco
          titolo="I tuoi dati"
          sottotitolo="Nome, telefono, data di nascita"
          icona="profilo"
          onPress={() => router.push('/profilo/dati')}
          separatore={false}
        />
        {dati ? (
          <Interruttore
            testID="consenso"
            etichetta="Offerte e sorprese"
            descrizione="Dal salone, via email o notifica. Gli avvisi sugli appuntamenti arrivano comunque."
            acceso={dati.consensoPromozioni}
            onCambia={(acceso) => void cambia(acceso)}
            disattivato={consensoInCorso}
          />
        ) : null}
        {avvisoConsenso ? <AvvisoInLinea>{avvisoConsenso}</AvvisoInLinea> : null}
        {dati ? (
          <Link
            href="/informativa"
            style={{
              alignSelf: 'flex-start',
              minHeight: tema.misura.areaToccabileMinima,
              justifyContent: 'center',
            }}
          >
            <Testo stile="secondario" colore="oro">
              Come usiamo i tuoi dati
            </Testo>
          </Link>
        ) : null}
      </View>

      <Sezione titolo="Il salone">
        {salone.isError ? (
          <ErroreSezione onRiprova={() => void salone.refetch()} />
        ) : salone.data ? (
          <SaloneNelProfilo salone={salone.data} />
        ) : (
          <GruppoSkeleton etichetta="Caricamento dei contatti del salone">
            <View style={{ gap: tema.spazio.s }}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
              ))}
            </View>
          </GruppoSkeleton>
        )}
      </Sezione>

      <Sezione titolo="Privacy e dati">
        <View>
          <RigaDiElenco
            titolo="Scarica i miei dati"
            sottotitolo={
              scarico === 'in-corso'
                ? 'Preparo il file…'
                : 'Un file con tutto ciò che sappiamo di te'
            }
            icona="scarica"
            onPress={() => void scarica()}
            inCorso={scarico === 'in-corso'}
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
        </View>
      </Sezione>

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
            Cancelliamo il tuo account e i tuoi dati personali e annulliamo gli appuntamenti futuri.
            Non si può tornare indietro.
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
    </ColonnaCliente>
  );
}

function IntestazioneSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento del profilo">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}>
        <AvatarSkeleton />
        <View style={{ flex: 1, gap: tema.spazio.xs }}>
          <Skeleton larghezza="30%" altezza={tema.spazio.s} />
          <Skeleton larghezza="70%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="50%" altezza={tema.spazio.m} />
        </View>
      </View>
    </GruppoSkeleton>
  );
}

/** Mentre si legge la sessione salvata: la sagoma dell'intestazione e di qualche riga. */
function ProfiloSkeleton() {
  return (
    <ColonnaCliente tipo="lettura">
      <IntestazioneSkeleton />
      <View style={{ gap: tema.spazio.s }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
        ))}
      </View>
    </ColonnaCliente>
  );
}

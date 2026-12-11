// Passo 3 della prenotazione (schermata 13, fondo oro): "Ci vediamo giovedì.", cosa, con chi e
// quando, quanto si paga in salone, fino a quando si sposta o si disdice, "Aggiungi al calendario"
// e "Indicazioni per il salone". I dati arrivano dagli appuntamenti del cliente (`miei_appuntamenti`),
// mai dai parametri della rotta: la schermata regge anche un ricaricamento del sito. Il limite per
// spostare lo dà il server (`modificabile_fino`); le ore del limite servono solo per la frase.
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Linking, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AzioneTesto } from '@/components/azione-testo';
import { Icona } from '@/components/icona';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { useMieiAppuntamenti, type Appuntamento } from '@/lib/appuntamenti';
import { aggiungiAlCalendario, eventoDaAppuntamento, type EsitoCalendario } from '@/lib/calendario';
import { larghezzaColonna } from '@/lib/navigazione/colonna-cliente';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { adessoServer } from '@/lib/orologio';
import {
  limiteModifica,
  prezzoEsteso,
  rigaConferma,
  titoloConferma,
  useRegole,
} from '@/lib/prenotazione';
import {
  collegamentiContatti,
  indirizzoCompleto,
  nomeSalone,
  useSalone,
  type DatiSalone,
} from '@/lib/salone';
import { tema, useLarghezza } from '@/theme';

export type PropsPassoConferma = {
  /** Id dell'appuntamento appena prenotato. */
  id: string;
  /** "Fine": alla Home, che mostra il nuovo prossimo appuntamento. */
  onFine: () => void;
};

/**
 * Cosa dire dopo "Aggiungi al calendario". Sul telefono, con "fatto" e "annullato" niente: il
 * cliente ha appena visto il modulo del sistema. Sul sito lo scarico non si vede sempre: si dice.
 */
function testoEsito(esito: EsitoCalendario): string | undefined {
  const sito = Platform.OS === 'web';
  switch (esito) {
    case 'negato':
      return 'Per aggiungerlo, consenti all’app di usare il calendario nelle Impostazioni.';
    case 'errore':
      return sito
        ? 'Non riesco a scaricare il file del calendario.'
        : 'Non riesco ad aprire il calendario del telefono.';
    case 'fatto':
      return sito
        ? 'File scaricato: aprilo per aggiungere l’appuntamento al calendario.'
        : undefined;
    default:
      return undefined;
  }
}

/** Dopo un secondo il pulsante risponde di nuovo, anche se il modulo del sistema non ha risposto. */
const bloccoCalendario = 1000;

export function PassoConferma({ id, onFine }: PropsPassoConferma) {
  const miei = useMieiAppuntamenti();
  const regole = useRegole();
  const salone = useSalone();
  const trovato = miei.data?.find((a) => a.id === id && a.stato === 'prenotato');
  // Un appuntamento già finito (la pagina riaperta giorni dopo) non è più da confermare.
  const passato = trovato !== undefined && trovato.fine <= adessoServer();
  const appuntamento = passato ? undefined : trovato;
  // Dopo la prenotazione il passo 2 mette il nuovo appuntamento nella cache, e la lista si
  // rilegge. Se non c'è, si aspetta una lettura fatta dopo l'apertura prima di dire "non c'è":
  // la cache potrebbe essere vecchia. Contatti e regole servono per righe secondarie.
  const inAttesa =
    (!trovato && (!miei.isFetchedAfterMount || miei.isFetching)) ||
    regole.isPending ||
    salone.isPending;

  return (
    <FondoOro onFine={onFine} spunta={!inAttesa && appuntamento !== undefined}>
      {inAttesa ? (
        <ConfermaSkeleton />
      ) : appuntamento && regole.data ? (
        <Contenuto
          appuntamento={appuntamento}
          fuso={regole.data.fuso}
          oreLimite={regole.data.oreLimiteModifica}
          salone={salone.data ?? null}
        />
      ) : (
        <NonTrovata
          motivo={passato ? 'passato' : miei.isError || regole.isError ? 'errore' : 'non_trovata'}
          onFine={onFine}
          onRiprova={() => {
            void miei.refetch();
            void regole.refetch();
          }}
        />
      )}
    </FondoOro>
  );
}

function FondoOro({
  onFine,
  spunta,
  children,
}: {
  onFine: () => void;
  /** La spunta dice "fatto": solo con la prenotazione davanti, mai durante il caricamento. */
  spunta: boolean;
  children: ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const inAlto = useMenuInAlto();
  // Solo in vista: da 900 punti le schede restano montate e la barra tornerebbe scura altrove.
  const inVista = useIsFocused();
  const larghezza = larghezzaColonna(useLarghezza(), 'lettura');
  return (
    <View testID="passo-conferma" style={{ flex: 1, backgroundColor: tema.colori.oro }}>
      {/* Ora e batteria scure sul fondo oro; tornano chiare quando la schermata se ne va. */}
      {inVista ? <StatusBar style="dark" /> : null}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingTop: inAlto ? tema.spazio.xl : top + tema.spazio.s,
          paddingBottom: Math.max(bottom, tema.spazio.m) + tema.spazio.m,
          paddingHorizontal: tema.spazio.margineSchermata,
        }}
      >
        <View style={{ flex: 1, width: '100%', maxWidth: larghezza, gap: tema.spazio.l }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: tema.misura.avatar,
            }}
          >
            {spunta ? (
              <View
                style={{
                  width: tema.misura.avatar,
                  height: tema.misura.avatar,
                  borderRadius: tema.raggio.pillola,
                  backgroundColor: tema.colori.suOro,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icona nome="spunta" peso="bold" misura="tessera" colore="oro" decorativa />
              </View>
            ) : (
              <View />
            )}
            <AzioneTesto
              titolo="Fine"
              colore="suOro"
              etichetta="Fine, torna alla Home"
              onPress={onFine}
              style={{ alignSelf: 'auto' }}
              testID="conferma-fine"
            />
          </View>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

function Contenuto({
  appuntamento: a,
  fuso,
  oreLimite,
  salone,
}: {
  appuntamento: Appuntamento;
  fuso: string;
  oreLimite: number | null;
  salone: DatiSalone | null;
}) {
  const [esito, setEsito] = useState<EsitoCalendario | null>(null);
  const inCorso = useRef(false);
  const collegamenti = salone ? collegamentiContatti(salone.contatti, Platform.OS) : {};
  // Già dentro il limite secondo il server (prenotato poco prima): come il server, dentro solo
  // dopo `modificabile_fino`. Spostare o disdire si fa solo con il salone.
  const bloccato = a.modificabileFino !== null && a.modificabileFino < adessoServer();
  const contatto = collegamenti.telefono
    ? { titolo: 'Chiama il salone', url: collegamenti.telefono }
    : collegamenti.whatsapp
      ? { titolo: 'Scrivi al salone su WhatsApp', url: collegamenti.whatsapp }
      : null;
  const avviso = esito ? testoEsito(esito) : undefined;

  // iPhone non legge da solo una zona che cambia.
  useEffect(() => {
    if (avviso && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(avviso);
  }, [avviso]);

  async function alCalendario() {
    // Due tocchi veloci aprirebbero due moduli (o scaricherebbero due file). Il blocco dura al
    // massimo un secondo: su iPhone il modulo chiuso trascinandolo giù può non rispondere mai, e
    // il pulsante non deve restare fermo per sempre. Nessuna attesa sul pulsante per lo stesso
    // motivo: il modulo del sistema è già il riscontro.
    if (inCorso.current) return;
    inCorso.current = true;
    const sblocca = setTimeout(() => {
      inCorso.current = false;
    }, bloccoCalendario);
    setEsito(null);
    const evento = eventoDaAppuntamento({
      id: a.id,
      servizio: a.servizio.nome,
      barbiere: a.barbiere.nome,
      inizio: a.inizio,
      fine: a.fine,
      salone: nomeSalone,
      indirizzo: salone ? indirizzoCompleto(salone.contatti) : null,
    });
    try {
      setEsito(await aggiungiAlCalendario(evento, fuso));
    } finally {
      clearTimeout(sblocca);
      inCorso.current = false;
    }
  }

  return (
    <>
      <View style={{ gap: tema.spazio.s }}>
        <Titolo livello="l" colore="suOro" testID="conferma-titolo">
          {titoloConferma(a.inizio, fuso, adessoServer())}
        </Titolo>
        <Testo stile="riga" colore="suOro">
          {rigaConferma(
            { servizio: a.servizio.nome, barbiere: a.barbiere.nome, inizio: a.inizio },
            fuso,
          )}
        </Testo>
      </View>
      <View
        style={{
          backgroundColor: tema.colori.suOro,
          borderRadius: tema.raggio.card,
          paddingHorizontal: tema.spazio.m,
        }}
      >
        <RigaValore etichetta="Da pagare in salone" valore={prezzoEsteso(a.prezzoCentesimi)} />
        <RigaValore
          etichetta="Disdici o sposta"
          valore={bloccato ? 'solo contattando il salone' : limiteModifica(oreLimite)}
          ultima
        />
      </View>
      {bloccato && contatto ? (
        <AzioneTesto
          titolo={contatto.titolo}
          colore="suOro"
          onPress={() => void Linking.openURL(contatto.url).catch(() => undefined)}
          style={{ alignSelf: 'flex-start' }}
          testID="conferma-contatto"
        />
      ) : null}
      <View style={{ flex: 1 }} />
      <View style={{ gap: tema.spazio.xs }}>
        <Pulsante
          titolo="Aggiungi al calendario"
          icona="data"
          variante="suOro"
          onPress={() => void alCalendario()}
          testID="conferma-calendario"
        />
        {avviso ? (
          <View
            accessible
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            aria-live="polite"
            style={{ gap: tema.spazio.xxs, alignItems: 'center' }}
          >
            <Testo stile="secondario" colore="suOro" style={{ textAlign: 'center' }}>
              {avviso}
            </Testo>
          </View>
        ) : null}
        {esito === 'negato' ? (
          <AzioneTesto
            titolo="Apri Impostazioni"
            colore="suOro"
            onPress={() => void Linking.openSettings().catch(() => undefined)}
          />
        ) : null}
        {collegamenti.mappa ? (
          <AzioneTesto
            titolo="Indicazioni per il salone →"
            etichetta="Indicazioni per il salone"
            colore="suOro"
            onPress={() => void Linking.openURL(collegamenti.mappa ?? '').catch(() => undefined)}
            testID="conferma-indicazioni"
          />
        ) : null}
      </View>
    </>
  );
}

function RigaValore({
  etichetta,
  valore,
  ultima,
}: {
  etichetta: string;
  valore: string;
  ultima?: boolean;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${etichetta}: ${valore}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        columnGap: tema.spazio.m,
        rowGap: tema.spazio.xxs,
        paddingVertical: tema.spazio.m,
        borderBottomWidth: ultima ? 0 : 1,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      <Testo colore="testoSecondario">{etichetta}</Testo>
      <Testo stile="riga" cifreFisse>
        {valore}
      </Testo>
    </View>
  );
}

const testiNonTrovata = {
  errore: { titolo: 'Non si carica.', testo: 'Controlla la connessione e riprova.' },
  non_trovata: {
    titolo: 'Non la trovo.',
    testo:
      'Questa prenotazione non è tra i tuoi appuntamenti attivi. I tuoi appuntamenti sono nella Home.',
  },
  passato: {
    titolo: 'È già passato.',
    testo: 'Questo appuntamento è già finito. I prossimi sono nella Home.',
  },
} as const;

function NonTrovata({
  motivo,
  onRiprova,
  onFine,
}: {
  motivo: keyof typeof testiNonTrovata;
  onRiprova: () => void;
  onFine: () => void;
}) {
  const { titolo, testo } = testiNonTrovata[motivo];
  return (
    <View style={{ gap: tema.spazio.m }}>
      <Titolo livello="l" colore="suOro">
        {titolo}
      </Titolo>
      <Testo stile="riga" colore="suOro">
        {testo}
      </Testo>
      {motivo === 'errore' ? (
        <Pulsante titolo="Riprova" variante="suOro" onPress={onRiprova} testID="conferma-riprova" />
      ) : (
        <Pulsante titolo="Vai alla Home" variante="suOro" onPress={onFine} />
      )}
    </View>
  );
}

function ConfermaSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento della conferma" style={{ gap: tema.spazio.l }}>
      <View style={{ gap: tema.spazio.s }}>
        <Skeleton
          altezza={tema.testo.titoloL.stile.lineHeight ?? 60}
          larghezza="80%"
          colore="suOroSecondario"
        />
        <Skeleton
          altezza={tema.testo.riga.stile.lineHeight ?? 22}
          larghezza="90%"
          colore="suOroSecondario"
        />
      </View>
      <Skeleton altezza={tema.misura.avatar * 2} raggio="card" colore="suOroSecondario" />
    </GruppoSkeleton>
  );
}

/** Mentre si legge la sessione salvata: il fondo oro con le sagome, mai una schermata vuota. */
export function PassoConfermaSkeleton({ onFine }: Pick<PropsPassoConferma, 'onFine'>) {
  return (
    <FondoOro onFine={onFine} spunta={false}>
      <ConfermaSkeleton />
    </FondoOro>
  );
}

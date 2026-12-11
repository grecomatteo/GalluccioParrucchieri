// Passo 3 della prenotazione (schermata 13, fondo oro): "Ci vediamo giovedì.", cosa, con chi e
// quando, quanto si paga in salone, fino a quando si sposta o si disdice, "Aggiungi al calendario"
// e "Indicazioni per il salone". I dati arrivano dagli appuntamenti del cliente (`miei_appuntamenti`),
// mai dai parametri della rotta: la schermata regge anche un ricaricamento del sito. Il limite per
// spostare lo dà il server (`modificabile_fino`); le ore del limite servono solo per la frase.
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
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
  collegamentoMappa,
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

/** Cosa dire dopo "Aggiungi al calendario"; con "fatto" e "annullato" niente. */
const esitoTesto: Partial<Record<EsitoCalendario, string>> = {
  negato:
    'Per aggiungerlo, consenti all’app di aggiungere eventi al calendario nelle Impostazioni.',
  errore: 'Non riesco ad aprire il calendario. Riprova più tardi.',
};

export function PassoConferma({ id, onFine }: PropsPassoConferma) {
  const miei = useMieiAppuntamenti();
  const regole = useRegole();
  const salone = useSalone();
  const appuntamento = miei.data?.find((a) => a.id === id && a.stato === 'prenotato');
  // Dopo la prenotazione la lista si rilegge: finché la lettura è in corso, l'appuntamento appena
  // creato può non esserci ancora. Contatti e regole servono solo per righe secondarie: se non
  // arrivano, quelle righe non si mostrano.
  const inAttesa =
    (!appuntamento && (miei.isPending || miei.isFetching)) || regole.isPending || salone.isPending;

  return (
    <FondoOro onFine={onFine} spunta={inAttesa || appuntamento !== undefined}>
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
          errore={miei.isError || regole.isError}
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
  spunta = true,
  children,
}: {
  onFine: () => void;
  /** La spunta dice "fatto": non c'è quando la prenotazione non si trova. */
  spunta?: boolean;
  children: ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const inAlto = useMenuInAlto();
  const larghezza = larghezzaColonna(useLarghezza(), 'lettura');
  return (
    <View testID="passo-conferma" style={{ flex: 1, backgroundColor: tema.colori.oro }}>
      {/* Ora e batteria scure sul fondo oro; tornano chiare quando la schermata se ne va. */}
      <StatusBar style="dark" />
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
  const [aprendo, setAprendo] = useState(false);
  const inCorso = useRef(false);
  const mappa = salone ? collegamentoMappa(salone.contatti, Platform.OS) : null;
  // Già dentro il limite (prenotato poco prima): spostare o disdire si fa solo con il salone.
  const bloccato = a.modificabileFino !== null && a.modificabileFino <= adessoServer();

  async function alCalendario() {
    // Due tocchi veloci aprirebbero due moduli (o scaricherebbero due file).
    if (inCorso.current) return;
    inCorso.current = true;
    setAprendo(true);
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
      inCorso.current = false;
      setAprendo(false);
    }
  }

  const avviso = esito ? esitoTesto[esito] : undefined;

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
          valore={bloccato ? 'solo chiamando il salone' : limiteModifica(oreLimite)}
          ultima
        />
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ gap: tema.spazio.xs }}>
        <Pulsante
          titolo="Aggiungi al calendario"
          icona="data"
          variante="suOro"
          inCaricamento={aprendo}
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
        {mappa ? (
          <AzioneTesto
            titolo="Indicazioni per il salone →"
            etichetta="Indicazioni per il salone"
            colore="suOro"
            onPress={() => void Linking.openURL(mappa).catch(() => undefined)}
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

function NonTrovata({
  errore,
  onRiprova,
  onFine,
}: {
  errore: boolean;
  onRiprova: () => void;
  onFine: () => void;
}) {
  return (
    <View style={{ gap: tema.spazio.m }}>
      <Titolo livello="l" colore="suOro">
        {errore ? 'Non si carica.' : 'Non la trovo.'}
      </Titolo>
      <Testo stile="riga" colore="suOro">
        {errore
          ? 'Controlla la connessione e riprova.'
          : 'Questa prenotazione non è tra i tuoi appuntamenti attivi. I tuoi appuntamenti sono nella Home.'}
      </Testo>
      {errore ? (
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
    <FondoOro onFine={onFine}>
      <ConfermaSkeleton />
    </FondoOro>
  );
}

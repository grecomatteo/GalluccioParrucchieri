// Passo 3 della prenotazione (schermata 13, fondo oro): "Ci vediamo giovedì.", cosa, con chi e
// quando, quanto si paga in salone, fino a quando si sposta o si disdice, "Aggiungi al calendario"
// e "Indicazioni per il salone". I dati arrivano dagli appuntamenti del cliente (`miei_appuntamenti`),
// mai dai parametri della rotta: la schermata regge anche un ricaricamento del sito. Il limite per
// spostare lo dà il server (`modificabile_fino`); le ore del limite servono solo per la frase.
import { useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AzioneTesto } from '@/components/azione-testo';
import { CardValori } from '@/components/card-valori';
import { Icona } from '@/components/icona';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { useMargineInAlto } from '@/components/zona-sicura';
import { useMieiAppuntamenti, useRileggiSeManca, type Appuntamento } from '@/lib/appuntamenti';
import { useAggiungiAlCalendario } from '@/lib/calendario/usa';
import { rigaConfermaCarta, useMiaCarta } from '@/lib/carta';
import { larghezzaColonna } from '@/lib/navigazione/colonna-cliente';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { adessoServer } from '@/lib/orologio';
import {
  limiteModifica,
  rigaConferma,
  rigaSpostamento,
  titoloConferma,
  useRegole,
} from '@/lib/prenotazione';
import { prezzoInEuro } from '@/lib/prezzo';
import { collegamentiContatti, useSalone, type DatiSalone } from '@/lib/salone';
import { tema, useLarghezza } from '@/theme';

export type PropsPassoConferma = {
  /** Id dell'appuntamento appena prenotato. */
  id: string;
  /** "Fine": alla Home, che mostra il nuovo prossimo appuntamento. */
  onFine: () => void;
  /** Se la prenotazione non si trova o è già passata: all'elenco dei suoi appuntamenti. */
  onAppuntamenti: () => void;
  /**
   * Spostamento: l'id dell'appuntamento vecchio. La conferma dice dov'era e, se il listino è
   * cambiato nel frattempo, il prezzo nuovo; "Fine" torna agli appuntamenti.
   */
  da?: string;
};

export function PassoConferma({ id, onFine, onAppuntamenti, da }: PropsPassoConferma) {
  const miei = useMieiAppuntamenti();
  const regole = useRegole();
  const salone = useSalone();
  const trovato = miei.data?.find((a) => a.id === id && a.stato === 'prenotato');
  useRileggiSeManca(miei, trovato !== undefined);
  // Un appuntamento già finito (la pagina riaperta giorni dopo) non è più da confermare.
  const passato = trovato !== undefined && trovato.fine <= adessoServer();
  const appuntamento = passato ? undefined : trovato;
  // Il vecchio solo se è davvero quello che il nuovo sostituisce: un `da` qualsiasi nell'indirizzo
  // (un altro appuntamento del cliente) non diventa "Spostato da…".
  const vecchio =
    da && trovato?.sostituisceId === da ? miei.data?.find((a) => a.id === da) : undefined;
  // Dopo la prenotazione il passo 2 mette il nuovo appuntamento nella cache, e la lista si
  // rilegge. Se non c'è, si aspetta una lettura fatta dopo l'apertura prima di dire "non c'è":
  // la cache potrebbe essere vecchia. Contatti e regole servono per righe secondarie.
  const inAttesa =
    (!trovato && (!miei.isFetchedAfterMount || miei.isFetching)) ||
    regole.isPending ||
    salone.isPending;

  return (
    <FondoOro
      onFine={onFine}
      spunta={!inAttesa && appuntamento !== undefined}
      spostamento={da !== undefined}
    >
      {inAttesa ? (
        <ConfermaSkeleton />
      ) : appuntamento && regole.data ? (
        <Contenuto
          appuntamento={appuntamento}
          fuso={regole.data.fuso}
          oreLimite={regole.data.oreLimiteModifica}
          salone={salone.data ?? null}
          vecchio={vecchio}
          spostamento={da !== undefined}
        />
      ) : (
        <NonTrovata
          motivo={passato ? 'passato' : miei.isError || regole.isError ? 'errore' : 'non_trovata'}
          onAppuntamenti={onAppuntamenti}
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
  spostamento = false,
  children,
}: {
  onFine: () => void;
  /** La spunta dice "fatto": solo con la prenotazione davanti, mai durante il caricamento. */
  spunta: boolean;
  /** Spostamento: la spunta e "Fine" lo dicono, e "Fine" torna agli appuntamenti. */
  spostamento?: boolean;
  children: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const inAlto = useMenuInAlto();
  // La zona che scorre comincia sotto la barra di stato (src/components/zona-sicura).
  const margineInAlto = useMargineInAlto();
  // Solo in vista: da 900 punti le schede restano montate e la barra tornerebbe scura altrove.
  const inVista = useIsFocused();
  const larghezza = larghezzaColonna(useLarghezza(), 'lettura');
  return (
    <View
      testID="passo-conferma"
      style={{ flex: 1, backgroundColor: tema.colori.oro, paddingTop: inAlto ? 0 : margineInAlto }}
    >
      {/* Ora e batteria scure sul fondo oro; tornano chiare quando la schermata se ne va. */}
      {inVista ? <StatusBar style="dark" /> : null}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingTop: inAlto ? tema.spazio.xl : tema.spazio.s,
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
              // Il primo elemento che lo screen reader legge: la prenotazione è fatta.
              <View
                accessible
                accessibilityRole="image"
                accessibilityLabel={
                  spostamento ? 'Spostamento confermato' : 'Prenotazione confermata'
                }
                testID="conferma-spunta"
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
              etichetta={spostamento ? 'Fine, torna ai tuoi appuntamenti' : 'Fine, torna alla Home'}
              onPress={onFine}
              aFilo="destra"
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
  vecchio,
  spostamento,
}: {
  appuntamento: Appuntamento;
  fuso: string;
  oreLimite: number | null;
  salone: DatiSalone | null;
  /** L'appuntamento spostato, se è uno spostamento e si trova fra i suoi. */
  vecchio?: Appuntamento;
  spostamento: boolean;
}) {
  const collegamenti = salone ? collegamentiContatti(salone.contatti, Platform.OS) : {};
  const calendario = useAggiungiAlCalendario(fuso, salone?.contatti ?? null);
  // La conferma non aspetta la carta: se non si legge, la riga non c'è e nessuno se ne accorge.
  const carta = useMiaCarta().data;
  // Già dentro il limite secondo il server (prenotato poco prima): come il server, dentro solo
  // dopo `modificabile_fino`. Spostare o disdire si fa solo con il salone.
  const bloccato = a.modificabileFino !== null && a.modificabileFino < adessoServer();
  const contatto = collegamenti.telefono
    ? { titolo: 'Chiama il salone', url: collegamenti.telefono }
    : collegamenti.whatsapp
      ? { titolo: 'Scrivi al salone su WhatsApp', url: collegamenti.whatsapp }
      : null;
  const { avviso, esito } = calendario;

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
        {vecchio ? (
          <Testo colore="suOro" testID="conferma-spostato">
            {rigaSpostamento(vecchio, a, fuso)}
          </Testo>
        ) : null}
      </View>
      <CardValori
        tono="suOro"
        voci={[
          { etichetta: 'Da pagare in salone', valore: prezzoInEuro(a.prezzoCentesimi) },
          {
            etichetta: 'Disdici o sposta',
            valore: bloccato ? 'solo contattando il salone' : limiteModifica(oreLimite),
          },
        ]}
      />
      {bloccato && contatto ? (
        <AzioneTesto
          titolo={contatto.titolo}
          colore="suOro"
          onPress={() => void Linking.openURL(contatto.url).catch(() => undefined)}
          style={{ alignSelf: 'flex-start' }}
          testID="conferma-contatto"
        />
      ) : null}
      {carta && !spostamento ? (
        <Testo colore="suOro" testID="conferma-carta">
          {rigaConfermaCarta(carta)}
        </Testo>
      ) : null}
      <View style={{ flex: 1 }} />
      <View style={{ gap: tema.spazio.xs }}>
        <Pulsante
          titolo="Aggiungi al calendario"
          icona="data"
          variante="suOro"
          onPress={() =>
            void calendario.aggiungi({
              id: a.id,
              servizio: a.servizio.nome,
              barbiere: a.barbiere.nome,
              inizio: a.inizio,
              fine: a.fine,
            })
          }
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
            titolo="Indicazioni per il salone"
            colore="suOro"
            onPress={() => void Linking.openURL(collegamenti.mappa ?? '').catch(() => undefined)}
            testID="conferma-indicazioni"
          />
        ) : null}
      </View>
    </>
  );
}

const testiNonTrovata = {
  errore: { titolo: 'Non si carica.', testo: 'Controlla la connessione e riprova.' },
  non_trovata: {
    titolo: 'Non lo trovo.',
    testo: 'Questo appuntamento non è tra i tuoi, o non è più attivo.',
  },
  passato: {
    titolo: 'È già passato.',
    testo: 'Questo appuntamento è già finito.',
  },
} as const;

function NonTrovata({
  motivo,
  onRiprova,
  onAppuntamenti,
}: {
  motivo: keyof typeof testiNonTrovata;
  onRiprova: () => void;
  onAppuntamenti: () => void;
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
        <Pulsante
          titolo="I tuoi appuntamenti"
          variante="suOro"
          onPress={onAppuntamenti}
          testID="conferma-appuntamenti"
        />
      )}
    </View>
  );
}

function ConfermaSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento della conferma" style={{ gap: tema.spazio.l }}>
      <View style={{ gap: tema.spazio.s }}>
        <Skeleton
          altezza={tema.testo.titoloL.stile.lineHeight ?? tema.spazio.xxl}
          larghezza="80%"
          colore="suOroSecondario"
        />
        <Skeleton
          altezza={tema.testo.riga.stile.lineHeight ?? tema.spazio.l}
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

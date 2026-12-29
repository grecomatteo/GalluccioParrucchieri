// Benvenuto: logo, titolo e i modi di accesso (Apple, Google, email), più "Dai prima un'occhiata"
// per entrare senza account. Google e Apple compaiono solo se il server li ha accesi
// (src/lib/accesso/provider.ts). È anche la pagina a cui tornano Google e Apple: se la sessione c'è
// già, si torna alla scheda da cui si era partiti (src/lib/ritorno.ts) o alla Home.
import * as AppleAuthentication from 'expo-apple-authentication';
import { Link, Stack, useIsFocused, useLocalSearchParams, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Icona } from '@/components/icona';
import { Logo } from '@/components/logo';
import { Marchio } from '@/components/marchio';
import { Pulsante } from '@/components/pulsante';
import { PulsanteAccesso } from '@/components/pulsante-accesso';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { accediConAppleIos, accediConProvider, type Esito } from '@/lib/accesso/azioni';
import { useProvider } from '@/lib/accesso/provider';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { useEsciDallAccesso } from '@/lib/navigazione/dopo-accesso';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';
import { tema, useLarghezza, usePaginaMontata } from '@/theme';

type ModoInCorso = 'apple' | 'google' | null;

const erroreDiRitorno = 'Accesso non completato. Riprova o scegli un altro modo.';

/** Perché si è rimasti fuori: una parola fissa nell'indirizzo, mai un testo. */
const motiviDiUscita: Partial<Record<string, string>> = {
  sessione: 'La sessione è terminata: accedi di nuovo per continuare.',
  codici:
    'Troppi codici sbagliati. Per sicurezza ti abbiamo fatto uscire: riprova tra un quarto d’ora.',
};

// Nell'HTML statico: titolo e niente motori di ricerca (src/lib/navigazione/metadati.ts).
export function generateMetadata() {
  return metadatiNascosti('Accedi');
}

export default function Benvenuto() {
  const { sessione, caricamento, configurato } = useSessione();
  const { provider, inLettura } = useProvider();
  const margini = useSafeAreaInsets();
  const centrato = useLarghezza() !== 'compatta';
  // Sul web, se Google o Apple non completano l'accesso, tornano qui con ?error=… nell'indirizzo:
  // si mostra un messaggio generico, mai il testo tecnico del provider.
  const { error: erroreRitorno, motivo } = useLocalSearchParams<{
    error?: string;
    motivo?: string;
  }>();
  const [appleNativo, setAppleNativo] = useState(false);
  const [errore, setErrore] = useState<string | null>(erroreRitorno ? erroreDiRitorno : null);
  const [inCorso, setInCorso] = useState<ModoInCorso>(null);

  // Solo quando questa è la schermata in vista (ritorno da Google o Apple, o pagina aperta già
  // collegati): se l'accesso avviene da email o codice, ci pensa quella schermata.
  // Una volta sola: Supabase manda più eventi per lo stesso accesso, e la scheda da ricordare
  // si consuma alla prima chiamata.
  const inVista = useIsFocused();
  const utente = sessione?.user.id;
  const giaPartito = useRef(false);
  const esciDallAccesso = useEsciDallAccesso();
  useEffect(() => {
    if (!utente || !inVista || giaPartito.current) return;
    giaPartito.current = true;
    void esciDallAccesso();
  }, [utente, inVista, esciDallAccesso]);

  // Chi chiude il benvenuto senza entrare non lascia una scheda da ricordare a un accesso futuro.
  const collegato = useRef(false);
  useEffect(() => {
    collegato.current = Boolean(utente);
  }, [utente]);
  useEffect(
    () => () => {
      if (!collegato.current) dimenticaRitorno();
    },
    [],
  );

  useEffect(() => {
    if (Platform.OS === 'ios') void AppleAuthentication.isAvailableAsync().then(setAppleNativo);
  }, []);

  async function esegui(modo: Exclude<ModoInCorso, null>, azione: () => Promise<Esito>) {
    setErrore(null);
    setInCorso(modo);
    const esito = await azione();
    setInCorso(null);
    if (!esito.ok && !esito.annullato) setErrore(esito.messaggio);
  }

  function daiUnOcchiata() {
    // Senza account si va alla Home, non alla scheda protetta toccata prima.
    dimenticaRitorno();
    vaiDopoAccesso();
  }

  // Mentre si legge la sessione, o si sta già andando via perché c'è, e mentre arrivano i
  // provider: al posto del pulsante la sua sagoma.
  const inAttesa = caricamento || Boolean(sessione) || (configurato && inLettura);
  // Finché ci si entra solo con l'email, una busta da sola non dice che si preme lì.
  const soloEmail = !provider.apple && !provider.google;

  // Mandati qui da una schermata la cui sessione è finita (src/lib/accesso/uscita.ts).
  // Questo e l'errore di ritorno, sul sito, solo a pagina montata: l'HTML statico non sa cosa c'è
  // nell'indirizzo (errore 418).
  const montata = usePaginaMontata();
  const perche = montata && !sessione && motivo ? motiviDiUscita[motivo] : undefined;

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Accedi' }} />
      <TitoloPagina titolo="Accedi" />
      {/* La zona che scorre comincia sotto la barra di stato (src/components/zona-sicura). */}
      <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: margini.top }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            alignItems: 'center',
            paddingTop: tema.spazio.xxl,
            paddingBottom: margini.bottom + tema.spazio.l,
            paddingLeft: margini.left + tema.spazio.margineSchermata,
            paddingRight: margini.right + tema.spazio.margineSchermata,
          }}
        >
          <View
            style={{
              flexGrow: 1,
              width: '100%',
              maxWidth: tema.misura.finestra,
              justifyContent: centrato ? 'center' : 'space-between',
              gap: tema.spazio.xxl,
            }}
          >
            <View style={{ alignItems: 'center' }}>
              <Logo posto="benvenuto" />
            </View>

            <Titolo livello="xl" style={centrato && { textAlign: 'center' }}>
              Accedi per prenotare.
            </Titolo>

            <View style={{ alignItems: 'center', gap: tema.spazio.l }}>
              {configurato ? (
                <>
                  {perche ? <AvvisoInLinea tipo="informazione">{perche}</AvvisoInLinea> : null}
                  {inAttesa ? (
                    <PulsanteInAttesa />
                  ) : soloEmail ? (
                    <Pulsante
                      titolo="Continua con l'email"
                      icona="email"
                      onPress={() => router.push('/accesso/email')}
                      style={{ alignSelf: 'stretch' }}
                    />
                  ) : (
                    <>
                      <Etichetta>Entra o registrati con</Etichetta>
                      <View
                        testID="modi-di-accesso"
                        style={{ flexDirection: 'row', gap: tema.spazio.s }}
                      >
                        {provider.apple ? (
                          <PulsanteAccesso
                            etichetta="Continua con Apple"
                            fondo="marchi"
                            inCaricamento={inCorso === 'apple'}
                            disattivato={inCorso !== null && inCorso !== 'apple'}
                            onPress={() =>
                              esegui(
                                'apple',
                                appleNativo ? accediConAppleIos : () => accediConProvider('apple'),
                              )
                            }
                          >
                            <Marchio nome="apple" />
                          </PulsanteAccesso>
                        ) : null}
                        {provider.google ? (
                          <PulsanteAccesso
                            etichetta="Continua con Google"
                            fondo="marchi"
                            inCaricamento={inCorso === 'google'}
                            disattivato={inCorso !== null && inCorso !== 'google'}
                            onPress={() => esegui('google', () => accediConProvider('google'))}
                          >
                            <Marchio nome="google" />
                          </PulsanteAccesso>
                        ) : null}
                        <PulsanteAccesso
                          etichetta="Continua con l'email"
                          fondo="oro"
                          disattivato={inCorso !== null}
                          onPress={() => router.push('/accesso/email')}
                        >
                          <Icona nome="email" misura="tessera" colore="suOro" decorativa />
                        </PulsanteAccesso>
                      </View>
                    </>
                  )}
                  {montata && errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
                </>
              ) : (
                <AvvisoInLinea>
                  {__DEV__
                    ? 'Backend non configurato: vedi .env.example.'
                    : 'L’accesso non è disponibile in questo momento. Riprova più tardi.'}
                </AvvisoInLinea>
              )}

              <AzioneTesto titolo="Dai prima un'occhiata" onPress={daiUnOcchiata} />

              {/* Con Google e Apple non c'è la casella della registrazione: si accetta continuando.
                L'informativa non si "accetta" (GDPR, art. 13): si mostra e basta. */}
              <Testo stile="secondario" style={{ textAlign: 'center' }}>
                Continuando accetti i{' '}
                <Link href="/termini" style={stileCollegamento}>
                  termini
                </Link>
                . Come usiamo i tuoi dati è scritto nell&apos;
                <Link href="/informativa" style={stileCollegamento}>
                  informativa
                </Link>
                .
              </Testo>
            </View>
          </View>
        </ScrollView>
      </View>
    </>
  );
}

const stileCollegamento = {
  color: tema.colori.testo,
  textDecorationLine: 'underline',
} as const;

function PulsanteInAttesa() {
  return (
    <GruppoSkeleton etichetta="Caricamento dei modi di accesso" style={{ alignSelf: 'stretch' }}>
      <Skeleton altezza={tema.misura.pulsantePrincipale} raggio="riga" />
    </GruppoSkeleton>
  );
}

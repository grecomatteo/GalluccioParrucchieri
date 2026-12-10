// Benvenuto: logo, titolo e i modi di accesso (Apple, Google, email), più "Dai prima un'occhiata"
// per entrare senza account. Google e Apple compaiono solo se il server li ha accesi
// (src/lib/accesso/provider.ts). È anche la pagina a cui tornano Google e Apple: se la sessione c'è
// già, si torna alla scheda da cui si era partiti (src/lib/ritorno.ts) o alla Home.
import * as AppleAuthentication from 'expo-apple-authentication';
import { Link, Stack, useIsFocused, useLocalSearchParams, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvvisoInLinea } from '@/components/avviso';
import { Icona } from '@/components/icona';
import { Logo } from '@/components/logo';
import { Marchio } from '@/components/marchio';
import { PulsanteAccesso } from '@/components/pulsante-accesso';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { accediConAppleIos, accediConProvider, type Esito } from '@/lib/accesso/azioni';
import { useProvider } from '@/lib/accesso/provider';
import { dimenticaRitorno, vaiDopoAccesso } from '@/lib/ritorno';
import { useSessione } from '@/lib/sessione';
import { tema, useLarghezza } from '@/theme';

type ModoInCorso = 'apple' | 'google' | null;

const erroreDiRitorno = 'Accesso non completato. Riprova o scegli un altro modo.';

export default function Benvenuto() {
  const { sessione, caricamento, configurato } = useSessione();
  const { provider, inLettura } = useProvider();
  const margini = useSafeAreaInsets();
  const centrato = useLarghezza() !== 'compatta';
  // Sul web, se Google o Apple non completano l'accesso, tornano qui con ?error=… nell'indirizzo:
  // si mostra un messaggio generico, mai il testo tecnico del provider.
  const { error: erroreRitorno } = useLocalSearchParams<{ error?: string }>();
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
  useEffect(() => {
    if (!utente || !inVista || giaPartito.current) return;
    giaPartito.current = true;
    vaiDopoAccesso();
  }, [utente, inVista]);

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
  // provider: al posto dei pulsanti le loro sagome, così la schermata non cambia forma.
  const inAttesa = caricamento || Boolean(sessione) || (configurato && inLettura);
  const allineamento = centrato ? 'center' : 'flex-start';
  // Sul telefono si tocca, al computer si clicca: il titolo dice "passi" sul sito.
  const titolo = Platform.OS === 'web' ? 'Prenota in tre passi.' : 'Prenota in tre tocchi.';

  return (
    <>
      <Stack.Screen options={{ headerShown: false, title: 'Accedi' }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: tema.colori.sfondo }}
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          paddingTop: margini.top + tema.spazio.xxl,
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

          <View style={{ gap: tema.spazio.s, alignItems: allineamento }}>
            <Titolo livello="xl" style={centrato && { textAlign: 'center' }}>
              {titolo}
            </Titolo>
            <Testo stile="secondario" style={centrato && { textAlign: 'center' }}>
              Scegli il servizio, il barbiere e l&apos;orario. Niente telefonate.
            </Testo>
          </View>

          <View style={{ alignItems: 'center', gap: tema.spazio.l }}>
            {configurato ? (
              <>
                <Etichetta>Entra o registrati con</Etichetta>
                {inAttesa ? (
                  <PulsantiInAttesa />
                ) : (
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
                )}
                {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
              </>
            ) : (
              <AvvisoInLinea>Backend non configurato: vedi .env.example.</AvvisoInLinea>
            )}

            <Pressable
              onPress={daiUnOcchiata}
              accessibilityRole="button"
              hitSlop={tema.spazio.s}
              style={({ pressed }) => ({
                minHeight: tema.misura.areaToccabileMinima,
                justifyContent: 'center',
                paddingHorizontal: tema.spazio.m,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Testo stile="pulsante">Dai prima un&apos;occhiata</Testo>
            </Pressable>

            {/* Con Google e Apple non c'è la casella della registrazione: si accetta continuando.
                L'informativa non si "accetta" (GDPR, art. 13): si dichiara di averla letta. */}
            <Testo stile="secondario" style={{ textAlign: 'center' }}>
              Continuando accetti i{' '}
              <Link href="/termini" style={stileCollegamento}>
                termini
              </Link>{' '}
              e confermi di aver letto l&apos;
              <Link href="/informativa" style={stileCollegamento}>
                informativa
              </Link>
              .
            </Testo>
          </View>
        </View>
      </ScrollView>
    </>
  );
}

const stileCollegamento = {
  color: tema.colori.testo,
  textDecorationLine: 'underline',
} as const;

function PulsantiInAttesa() {
  return (
    <GruppoSkeleton
      etichetta="Caricamento dei modi di accesso"
      style={{ flexDirection: 'row', gap: tema.spazio.s }}
    >
      <Skeleton
        larghezza={tema.misura.pulsanteAccesso}
        altezza={tema.misura.pulsanteAccesso}
        raggio="riga"
      />
      <Skeleton
        larghezza={tema.misura.pulsanteAccesso}
        altezza={tema.misura.pulsanteAccesso}
        raggio="riga"
      />
      <Skeleton
        larghezza={tema.misura.pulsanteAccesso}
        altezza={tema.misura.pulsanteAccesso}
        raggio="riga"
      />
    </GruppoSkeleton>
  );
}

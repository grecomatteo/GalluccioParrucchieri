// I dati personali del cliente: nome, cognome, data di nascita, telefono. Si salvano con un
// pulsante, con gli stessi controlli della registrazione; l'email non si cambia da qui.
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useCanGoBack, useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Campo, type RiferimentoCampo } from '@/components/campo';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo, type PropsModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import { chiaviProfilo, useProfilo, type Profilo } from '@/lib/profilo';
import { salvaDatiPersonali } from '@/lib/profilo/azioni';
import {
  dataPerIlCampo,
  validaDatiPersonali,
  type CampoDatiPersonali,
  type DatiPersonaliGrezzi,
} from '@/lib/profilo/validazione';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function DatiPersonaliPagina() {
  // Aperta da un indirizzo (sul sito, o ricaricando la pagina) non ha nulla dietro: la freccia
  // porta al profilo.
  const senzaIndietro = !useCanGoBack();
  return (
    <>
      {senzaIndietro ? <Stack.Screen options={{ headerLeft: () => <VersoIlProfilo /> }} /> : null}
      <RichiedeAccesso scheda="profilo" attesa={<ModuloSkeleton />}>
        <Contenuto />
      </RichiedeAccesso>
    </>
  );
}

function VersoIlProfilo() {
  return (
    <Pressable
      onPress={() => router.replace('/profilo')}
      accessibilityRole="button"
      accessibilityLabel="Torna al profilo"
      hitSlop={tema.spazio.s}
      style={{
        minWidth: tema.misura.areaToccabileMinima,
        minHeight: tema.misura.areaToccabileMinima,
        justifyContent: 'center',
      }}
    >
      <Icona nome="indietro" colore="testo" decorativa />
    </Pressable>
  );
}

function Contenuto() {
  const profilo = useProfilo();
  if (profilo.isError) {
    return (
      <ModuloSopraIlMenu>
        <ErroreSezione onRiprova={() => void profilo.refetch()} />
      </ModuloSopraIlMenu>
    );
  }
  if (profilo.data === undefined) return <ModuloSkeleton />;
  return <Modulo iniziale={profilo.data} />;
}

function grezziDa(profilo: Profilo | null): DatiPersonaliGrezzi {
  return {
    nome: profilo?.nome ?? '',
    cognome: profilo?.cognome ?? '',
    dataNascita: dataPerIlCampo(profilo?.dataNascita),
    telefono: profilo?.telefono ?? '',
  };
}

const ordineCampi: CampoDatiPersonali[] = ['nome', 'cognome', 'dataNascita', 'telefono'];

function Modulo({ iniziale }: { iniziale: Profilo | null }) {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? '';
  const client = useQueryClient();
  const [valori, setValori] = useState<DatiPersonaliGrezzi>(() => grezziDa(iniziale));
  const [errori, setErrori] = useState<Partial<Record<CampoDatiPersonali, string>>>({});
  const [avviso, setAvviso] = useState<string | null>(null);
  const [inCorso, setInCorso] = useState(false);
  // Il pulsante si blocca da solo, "Fatto" sulla tastiera no: senza questo blocco due invii
  // farebbero due salvataggi e due "indietro", e il secondo chiuderebbe anche il profilo.
  const salvataggio = useRef(false);
  // Si torna indietro solo se la pagina è ancora quella in vista: chi è già tornato a mano
  // durante il salvataggio non deve perdere un'altra schermata.
  const aFuoco = useIsFocused();
  const aFuocoOra = useRef(aFuoco);
  useEffect(() => {
    aFuocoOra.current = aFuoco;
  }, [aFuoco]);
  const refNome = useRef<RiferimentoCampo>(null);
  const refCognome = useRef<RiferimentoCampo>(null);
  const refData = useRef<RiferimentoCampo>(null);
  const refTelefono = useRef<RiferimentoCampo>(null);

  function cambia(campo: CampoDatiPersonali, valore: string) {
    setValori((v) => ({ ...v, [campo]: valore }));
    if (errori[campo]) setErrori((e) => ({ ...e, [campo]: undefined }));
  }

  async function salva() {
    if (salvataggio.current) return;
    setAvviso(null);
    const esito = validaDatiPersonali(valori);
    if (!esito.dati) {
      setErrori(esito.errori);
      // Il pulsante resta attivo e porta al primo errore (specifica, "Registrazione").
      const primo = ordineCampi.find((c) => esito.errori[c]);
      const riferimenti = {
        nome: refNome,
        cognome: refCognome,
        dataNascita: refData,
        telefono: refTelefono,
      };
      if (primo) riferimenti[primo].current?.focus();
      return;
    }
    setErrori({});
    salvataggio.current = true;
    setInCorso(true);
    const salvato = await salvaDatiPersonali(supabase(), idUtente, esito.dati);
    if (!salvato.ok) {
      salvataggio.current = false;
      setInCorso(false);
      setAvviso(salvato.messaggio);
      return;
    }
    await client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    salvataggio.current = false;
    setInCorso(false);
    if (!aFuocoOra.current) return;
    if (router.canGoBack()) router.back();
    else router.replace('/profilo');
  }

  return (
    <ModuloSopraIlMenu
      piede={
        <View style={{ width: '100%', maxWidth: tema.larghezza.lettura, alignSelf: 'center' }}>
          <Pulsante titolo="Salva" onPress={() => void salva()} inCaricamento={inCorso} />
        </View>
      }
    >
      <View
        style={{
          width: '100%',
          maxWidth: tema.larghezza.lettura,
          alignSelf: 'center',
          gap: tema.spazio.m,
        }}
      >
        <Titolo livello="m">I tuoi dati.</Titolo>
        <Campo
          ref={refNome}
          etichetta="Nome"
          value={valori.nome}
          onChangeText={(v) => cambia('nome', v)}
          errore={errori.nome}
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          onSubmitEditing={() => refCognome.current?.focus()}
        />
        <Campo
          ref={refCognome}
          etichetta="Cognome"
          value={valori.cognome}
          onChangeText={(v) => cambia('cognome', v)}
          errore={errori.cognome}
          autoComplete="family-name"
          textContentType="familyName"
          returnKeyType="next"
          onSubmitEditing={() => refData.current?.focus()}
        />
        <Campo
          ref={refData}
          etichetta="Data di nascita"
          icona="compleanno"
          value={valori.dataNascita}
          onChangeText={(v) => cambia('dataNascita', v)}
          errore={errori.dataNascita}
          aiuto="GG/MM/AAAA. Serve solo per gli auguri, se li hai accesi nel profilo."
          placeholder="GG/MM/AAAA"
          keyboardType="numbers-and-punctuation"
          autoComplete="birthdate-full"
          returnKeyType="next"
          onSubmitEditing={() => refTelefono.current?.focus()}
        />
        <Campo
          ref={refTelefono}
          etichetta="Telefono"
          icona="telefono"
          value={valori.telefono}
          onChangeText={(v) => cambia('telefono', v)}
          errore={errori.telefono}
          aiuto="Il salone lo usa solo per i tuoi appuntamenti."
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="done"
          onSubmitEditing={() => void salva()}
        />
        <View style={{ gap: tema.spazio.xxs }}>
          <Testo stile="secondario" colore="testo">
            Email
          </Testo>
          <Testo colore="testoSecondario">{sessione?.user.email ?? ''}</Testo>
        </View>
        {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
      </View>
    </ModuloSopraIlMenu>
  );
}

function ModuloSkeleton() {
  return (
    <ModuloSopraIlMenu>
      <GruppoSkeleton etichetta="Caricamento dei tuoi dati">
        <View style={{ gap: tema.spazio.m }}>
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="controllo" />
          ))}
        </View>
      </GruppoSkeleton>
    </ModuloSopraIlMenu>
  );
}

/** Il menu del cliente resta visibile sotto il modulo: il pulsante Salva sta sopra di lui. */
function ModuloSopraIlMenu(props: Omit<PropsModulo, 'spazioInFondo'>) {
  return <SchermataModulo {...props} spazioInFondo={useSpazioSottoIlMenu()} />;
}

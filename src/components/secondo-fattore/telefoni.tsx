// I telefoni che danno il codice di accesso: elenco, aggiunta, e togliere quello che non si usa più.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  leggiTelefoni,
  massimoTelefoni,
  togliTelefono,
  type TelefonoDeiCodici,
} from '@/lib/accesso/secondo-fattore';
import { chiaviGestionale, dalGiorno } from '@/lib/gestionale';
import { useSalone } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

/** I telefoni di chi è entrato, dal server. */
export function useTelefoni() {
  const idUtente = useSessione().sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviGestionale.telefoni(idUtente ?? ''),
    queryFn: () => leggiTelefoni(supabase()),
    enabled: idUtente !== null,
    // Un altro dispositivo può averne aggiunto o tolto uno.
    staleTime: 0,
  });
}

export function CodiceDiAccesso() {
  const telefoni = useTelefoni();
  const fuso = useSalone().data?.fuso;
  const [daTogliere, setDaTogliere] = useState<TelefonoDeiCodici | null>(null);
  const [aperto, setAperto] = useState(false);
  const [inCorso, setInCorso] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const occupato = useRef(false);

  async function togli() {
    // Anche mentre il pannello si chiude: un secondo tocco non ripete.
    if (occupato.current || !daTogliere || !aperto) return;
    occupato.current = true;
    setErrore(null);
    setInCorso(true);
    // Se era quello con cui si è entrati, la guardia chiede subito il codice dell'altro.
    const esito = await togliTelefono(daTogliere.id);
    await telefoni.refetch();
    occupato.current = false;
    setInCorso(false);
    setAperto(false);
    if (!esito.ok) setErrore(esito.messaggio);
  }

  const elenco = telefoni.data;
  return (
    <>
      <View style={{ gap: tema.spazio.xs }}>
        <Titolo livello="m">Codice di accesso.</Titolo>
        <Testo colore="testoSecondario">
          Quando entri con la password ti chiediamo anche il codice che trovi sul tuo telefono.
        </Testo>
      </View>
      {elenco === undefined ? (
        telefoni.isError ? (
          <ErroreSezione onRiprova={() => void telefoni.refetch()} testID="errore-telefoni" />
        ) : (
          <GruppoSkeleton etichetta="Caricamento dei telefoni">
            <View style={{ gap: tema.spazio.s }} testID="attesa-telefoni">
              <Skeleton altezza={tema.misura.campo} raggio="riga" />
              <Skeleton altezza={tema.misura.pulsantePrincipale} raggio="riga" />
            </View>
          </GruppoSkeleton>
        )
      ) : (
        <>
          {elenco.length > 0 ? (
            <GruppoRighe testID="elenco-telefoni">
              {elenco.map((t, i) => (
                <RigaDiElenco
                  key={t.id}
                  titolo={t.nome}
                  sottotitolo={fuso ? `Collegato ${dalGiorno(t.dal, fuso)}` : 'Collegato'}
                  icona="telefono"
                  onPress={
                    elenco.length > 1
                      ? () => {
                          setDaTogliere(t);
                          setAperto(true);
                        }
                      : undefined
                  }
                  separatore={i < elenco.length - 1}
                  testID={`telefono-${t.id}`}
                />
              ))}
            </GruppoRighe>
          ) : (
            <AvvisoInLinea tipo="informazione">
              Non è attivo: chi scopre la tua password vede i dati dei clienti.
            </AvvisoInLinea>
          )}
          {elenco.length === 1 ? (
            <AvvisoInLinea tipo="informazione">
              Collega anche un secondo telefono: se perdi questo, entri con l’altro. Se cambi
              telefono, collega quello nuovo e poi togli questo.
            </AvvisoInLinea>
          ) : null}
          {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
          {elenco.length < massimoTelefoni ? (
            <Pulsante
              titolo={elenco.length === 0 ? 'Attiva il codice' : 'Collega un altro telefono'}
              variante={elenco.length < 2 ? 'principale' : 'secondario'}
              onPress={() => router.push('/salone/codice/nuovo')}
              testID="collega-telefono"
            />
          ) : null}
        </>
      )}
      <PannelloDalBasso
        visibile={aperto}
        onChiudi={() => !inCorso && setAperto(false)}
        chiudibile={!inCorso}
        titolo={`Togliere “${daTogliere?.nome ?? ''}”?`}
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            I suoi codici non valgono più. Se sei entrato con questo telefono, ti chiediamo subito
            il codice dell’altro: tienilo a portata di mano.
          </Testo>
          <Pulsante
            titolo="Sì, togli il telefono"
            variante="pericolo"
            inCaricamento={inCorso}
            onPress={() => void togli()}
          />
          <Pulsante
            titolo="No, lascialo"
            variante="secondario"
            disattivato={inCorso}
            onPress={() => setAperto(false)}
          />
        </View>
      </PannelloDalBasso>
    </>
  );
}

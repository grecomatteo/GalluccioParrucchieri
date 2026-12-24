// "Servizi e prezzi" (schermata 36): i servizi nell'ordine in cui li vedono i clienti, anche quelli
// nascosti. Tocco su una riga: il modulo del servizio. Maniglia (sul sito le frecce): l'ordine, che
// si vede subito e si salva dopo. "Aggiungi servizio" in basso. Solo il proprietario; senza rete si
// guarda e basta.
import { router } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ElencoRiordinabile } from '@/components/elenco-riordinabile';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  erroreServizio,
  inOrdine,
  motivoNascosto,
  testoChiLoFa,
  testoDurataServizio,
  testoErroreServizio,
  useRiordinaServizi,
  useServiziDelSalone,
  useSoloLettura,
  type BarbiereDelSalone,
  type ServiziDelSalone,
  type ServizioDelSalone,
} from '@/lib/gestionale';
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';
import { prezzoDiListino } from '@/lib/prezzo';
import { tema } from '@/theme';
import { useFinestraStrettissima } from '@/theme/scala-sito';

export const testoSenzaReteServizi =
  'Senza rete i servizi si possono solo guardare. Le modifiche si fanno quando torna la connessione.';

const spiegazione =
  Platform.OS === 'web'
    ? 'I clienti li vedono in quest’ordine. Tocca un servizio per cambiarlo, usa le frecce per spostarlo.'
    : 'I clienti li vedono in quest’ordine. Tocca un servizio per cambiarlo, trascina la maniglia o toccala per spostarlo.';

export function ElencoServizi() {
  const lettura = useServiziDelSalone();
  if (lettura.data !== undefined) return <Elenco dati={lettura.data} />;
  return lettura.isError ? (
    <Contenitore>
      <Intestazione />
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-servizi" />
    </Contenitore>
  ) : (
    <ElencoSkeleton />
  );
}

function Elenco({ dati }: { dati: ServiziDelSalone }) {
  const soloLettura = useSoloLettura();
  const riordina = useRiordinaServizi();
  // L'ordine appena scelto, finché la rilettura non lo conferma (o lo smentisce).
  const [ordine, setOrdine] = useState<readonly string[] | null>(null);
  const giro = useRef(0);
  const [avviso, setAvviso] = useState<string | null>(null);
  const servizi = useMemo(() => inOrdine(dati.servizi, ordine), [dati.servizi, ordine]);

  // Una richiesta alla volta: spostamenti rapidi (tre "Sposta giù" di fila, VoiceOver) mandati
  // insieme potrebbero arrivare al server in un altro ordine e lasciare salvato uno vecchio. Mentre
  // una è in volo si tiene solo l'ultimo ordine scelto, che parte appena quella finisce.
  const inVolo = useRef(false);
  const prossimo = useRef<string[] | null>(null);

  function manda(ids: string[]) {
    const questo = ++giro.current;
    inVolo.current = true;
    riordina
      .mutateAsync(ids)
      .catch((errore: unknown) => {
        // Un ordine più nuovo in coda prende il suo posto: l'errore di questo non conta più.
        if (prossimo.current !== null || questo !== giro.current) return;
        const e = erroreServizio(errore);
        setAvviso(
          e.azione === 'rete' || e.azione === 'ricarica'
            ? testoErroreServizio(e)
            : `L’ordine non si è salvato. ${testoErroreServizio(e)}`,
        );
      })
      .finally(() => {
        inVolo.current = false;
        const dopo = prossimo.current;
        prossimo.current = null;
        if (dopo !== null) manda(dopo);
        else if (questo === giro.current) setOrdine(null);
      });
  }

  function onRiordina(nuovi: ServizioDelSalone[]) {
    const ids = nuovi.map((s) => s.id);
    setOrdine(ids);
    setAvviso(null);
    if (inVolo.current) prossimo.current = ids;
    else manda(ids);
  }

  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Aggiungi servizio"
          icona="piu"
          onPress={() => router.push('/salone/servizi/nuovo')}
          testID="aggiungi-servizio"
        />
      }
    >
      <Intestazione />
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteServizi}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      {servizi.length === 0 ? (
        <Testo colore="testoSecondario" testID="servizi-vuoto">
          Ancora nessun servizio. Aggiungi il primo: nome, durata, prezzo e chi lo fa.
        </Testo>
      ) : (
        <ElencoRiordinabile
          voci={servizi}
          chiave={(s) => s.id}
          nome={(s) => s.nome}
          disegna={(s) => <RigaServizio servizio={s} barbieri={dati.barbieri} />}
          onRiordina={onRiordina}
          disattivato={soloLettura}
          testID="elenco-servizi"
        />
      )}
    </Contenitore>
  );
}

function Intestazione() {
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Titolo livello="m">Servizi e prezzi.</Titolo>
      <Testo colore="testoSecondario">{spiegazione}</Testo>
    </View>
  );
}

/** Nome, poi "durata · prezzo · chi lo fa", e sotto perché i clienti non lo vedono, se è così. */
function RigaServizio({
  servizio,
  barbieri,
}: {
  servizio: ServizioDelSalone;
  barbieri: readonly BarbiereDelSalone[];
}) {
  const dettagli = [
    testoDurataServizio(servizio, barbieri),
    prezzoDiListino(servizio.prezzoCentesimi),
    testoChiLoFa(servizio, barbieri),
  ].join(' · ');
  const nascosto = motivoNascosto(servizio, barbieri);
  // Con lo zoom al 200% la freccia toglie posto al nome ("Trattamento" si spezzava).
  const strettissima = useFinestraStrettissima();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/salone/servizi/[id]', params: { id: servizio.id } })}
      accessibilityRole="button"
      accessibilityLabel={[servizio.nome, dettagli, nascosto].filter(Boolean).join(', ')}
      testID={`servizio-${servizio.id}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.s,
        minHeight: tema.misura.areaToccabileMinima,
        paddingVertical: tema.spazio.xs,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga" colore={nascosto ? 'testoSecondario' : undefined}>
          {servizio.nome}
        </Testo>
        <Testo stile="secondario">{dettagli}</Testo>
        {nascosto ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xxs }}>
            <Icona nome="nascondi" colore="testoTenue" misura="blocco" decorativa />
            <Testo stile="secondario" colore="testoTenue">
              {nascosto}
            </Testo>
          </View>
        ) : null}
      </View>
      {strettissima ? null : <Icona nome="avanti" colore="testoSecondario" decorativa />}
    </Pressable>
  );
}

/** Il menu del gestionale sotto i 900 punti resta visibile: il pulsante sta sopra di lui. */
export function Contenitore({
  children,
  piede,
  soloTesto,
}: {
  children: ReactNode;
  piede?: ReactNode;
  /** Lo skeleton: niente da toccare, la zona che scorre si raggiunge con Tab sul sito. */
  soloTesto?: boolean;
}) {
  return (
    <SchermataModulo spazioInFondo={useSpazioSottoIlMenu()} piede={piede} soloTesto={soloTesto}>
      {children}
    </SchermataModulo>
  );
}

function ElencoSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento dei servizi">
        <View style={{ gap: tema.spazio.m }} testID="attesa-servizi">
          <Skeleton larghezza="60%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ gap: tema.spazio.xs }}>
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton
                key={i}
                altezza={tema.misura.pulsanteSecondario + tema.spazio.l}
                raggio="riga"
              />
            ))}
          </View>
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

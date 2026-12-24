// Barbieri (PR 20b): i barbieri nell'ordine in cui li vedono i clienti, anche quelli disattivati.
// Tocco su una riga: il modulo del barbiere. Maniglia (sul sito le frecce): l'ordine, che si vede
// subito e si salva dopo (`riordina_barbieri`). "Aggiungi barbiere" in basso. Solo il proprietario;
// senza rete si guarda e basta. Legge gli stessi dati di "Servizi e prezzi".
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { PixelRatio, Platform, Pressable, View } from 'react-native';

import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { ElencoRiordinabile } from '@/components/elenco-riordinabile';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import {
  erroreBarbiere,
  motivoNonPrenotabile,
  testoErroreBarbiere,
  testoSenzaReteBarbieri,
  testoServiziDelBarbiere,
  useRiordinaBarbieri,
  useServiziDelSalone,
  usePuliziaFotoOrfane,
  useSoloLettura,
  type BarbiereDelSalone,
  type ServiziDelSalone,
  type ServizioDelSalone,
} from '@/lib/gestionale';
import { urlFoto } from '@/lib/salone';
import { tema } from '@/theme';
import { useFinestraStrettissima } from '@/theme/scala-sito';

import { Contenitore } from './elenco-servizi';

/** La foto nelle righe: piccola come un'area toccabile, così la riga resta bassa. */
export const latoFotoRiga = tema.misura.areaToccabileMinima;

const spiegazione =
  Platform.OS === 'web'
    ? 'I clienti li vedono in quest’ordine. Tocca un barbiere per cambiarlo, usa le frecce per spostarlo.'
    : 'I clienti li vedono in quest’ordine. Tocca un barbiere per cambiarlo, trascina la maniglia o toccala per spostarlo.';

export function ElencoBarbieri() {
  const lettura = useServiziDelSalone();
  if (lettura.data !== undefined) return <Elenco dati={lettura.data} />;
  return lettura.isError ? (
    <Contenitore>
      <Intestazione />
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="errore-barbieri" />
    </Contenitore>
  ) : (
    <ElencoSkeleton />
  );
}

/** I barbieri nell'ordine `ids`; quelli che non ci sono (appena aggiunti da altri) vanno in fondo. */
function inOrdine(barbieri: readonly BarbiereDelSalone[], ids: readonly string[] | null) {
  if (!ids) return [...barbieri];
  const posto = new Map(ids.map((id, i) => [id, i]));
  return [...barbieri].sort(
    (a, b) => (posto.get(a.id) ?? ids.length) - (posto.get(b.id) ?? ids.length),
  );
}

function Elenco({ dati }: { dati: ServiziDelSalone }) {
  const soloLettura = useSoloLettura();
  usePuliziaFotoOrfane(!soloLettura);
  const riordina = useRiordinaBarbieri();
  // L'ordine appena scelto, finché la rilettura non lo conferma (o lo smentisce).
  const [ordine, setOrdine] = useState<readonly string[] | null>(null);
  const giro = useRef(0);
  const [avviso, setAvviso] = useState<string | null>(null);
  const barbieri = useMemo(() => inOrdine(dati.barbieri, ordine), [dati.barbieri, ordine]);

  // Una richiesta alla volta: gli spostamenti fatti mentre una è in volo si accumulano e parte solo
  // l'ultimo ordine, dopo. Così il server non riceve mai due ordini in corsa tra loro.
  const inVolo = useRef(false);
  const prossimo = useRef<string[] | null>(null);

  function manda(ids: string[]) {
    const questo = ++giro.current;
    inVolo.current = true;
    riordina
      .mutateAsync(ids)
      .catch((errore: unknown) => {
        // Un ordine più nuovo è già in coda: l'errore di questo non conta più.
        if (prossimo.current !== null || questo !== giro.current) return;
        const e = erroreBarbiere(errore);
        setAvviso(
          e.azione === 'rete' || e.azione === 'ricarica'
            ? testoErroreBarbiere(e)
            : `L’ordine non si è salvato. ${testoErroreBarbiere(e)}`,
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

  function onRiordina(nuovi: BarbiereDelSalone[]) {
    const ids = nuovi.map((b) => b.id);
    setOrdine(ids);
    setAvviso(null);
    if (inVolo.current) prossimo.current = ids;
    else manda(ids);
  }

  return (
    <Contenitore
      piede={
        <Pulsante
          titolo="Aggiungi barbiere"
          icona="piu"
          onPress={() => router.push('/salone/barbieri/nuovo')}
          testID="aggiungi-barbiere"
        />
      }
    >
      <Intestazione />
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">{testoSenzaReteBarbieri}</AvvisoInLinea>
      ) : null}
      {avviso ? <AvvisoInLinea tipo="errore">{avviso}</AvvisoInLinea> : null}
      {barbieri.length === 0 ? (
        <Testo colore="testoSecondario" testID="barbieri-vuoto">
          Ancora nessun barbiere. Aggiungi il primo: nome, foto e servizi che fa.
        </Testo>
      ) : (
        <ElencoRiordinabile
          voci={barbieri}
          chiave={(b) => b.id}
          nome={(b) => b.nome}
          disegna={(b) => <RigaBarbiere barbiere={b} servizi={dati.servizi} />}
          onRiordina={onRiordina}
          disattivato={soloLettura}
          testID="elenco-barbieri"
        />
      )}
    </Contenitore>
  );
}

function Intestazione() {
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Titolo livello="m">Barbieri.</Titolo>
      <Testo colore="testoSecondario">{spiegazione}</Testo>
    </View>
  );
}

/** Foto, nome, i servizi che fa e, sotto, perché i clienti non lo prenotano, se è così. */
function RigaBarbiere({
  barbiere,
  servizi,
}: {
  barbiere: BarbiereDelSalone;
  servizi: readonly ServizioDelSalone[];
}) {
  // Con lo zoom al 200% la foto va sopra: accanto, il nome si spezzava a metà.
  const inColonna = useFinestraStrettissima();
  const dettagli = testoServiziDelBarbiere(barbiere.id, servizi);
  const motivo = motivoNonPrenotabile(barbiere, servizi);
  const foto = urlFoto(barbiere.fotoPercorso, PixelRatio.getPixelSizeForLayoutSize(latoFotoRiga));
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/salone/barbieri/[id]', params: { id: barbiere.id } })
      }
      accessibilityRole="button"
      accessibilityLabel={[barbiere.nome, dettagli, motivo].filter(Boolean).join(', ')}
      testID={`barbiere-${barbiere.id}`}
      style={({ pressed }) => ({
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: tema.spazio.s,
        minHeight: tema.misura.areaToccabileMinima,
        paddingVertical: tema.spazio.xs,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <View style={{ opacity: barbiere.attivo ? 1 : tema.opacita.disattivato }}>
        <Avatar nome={barbiere.nome} foto={foto} misura={latoFotoRiga} decorativo />
      </View>
      <View
        style={{ ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }), gap: tema.spazio.xxs }}
      >
        <Testo stile="riga" colore={barbiere.attivo ? undefined : 'testoSecondario'}>
          {barbiere.nome}
        </Testo>
        <Testo stile="secondario">{dettagli}</Testo>
        {motivo ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.xxs }}>
            <Icona nome="nascondi" colore="testoTenue" misura="blocco" decorativa />
            <Testo stile="secondario" colore="testoTenue" style={{ flexShrink: 1 }}>
              {motivo}
            </Testo>
          </View>
        ) : null}
      </View>
      {inColonna ? null : <Icona nome="avanti" colore="testoSecondario" decorativa />}
    </Pressable>
  );
}

function ElencoSkeleton() {
  return (
    <Contenitore soloTesto>
      <GruppoSkeleton etichetta="Caricamento dei barbieri">
        <View style={{ gap: tema.spazio.m }} testID="attesa-barbieri">
          <Skeleton larghezza="40%" altezza={tema.spazio.xl} />
          <Skeleton larghezza="90%" altezza={tema.spazio.m} />
          <View style={{ gap: tema.spazio.xs }}>
            {Array.from({ length: 4 }, (_, i) => (
              <View
                key={i}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: tema.spazio.s,
                  padding: tema.spazio.s,
                  borderRadius: tema.raggio.riga,
                  borderWidth: 1,
                  borderColor: tema.colori.bordo,
                }}
              >
                <AvatarSkeleton misura={latoFotoRiga} />
                <View style={{ flex: 1, gap: tema.spazio.xs }}>
                  <Skeleton larghezza="50%" altezza={tema.spazio.m} raggio="controllo" />
                  <Skeleton larghezza="70%" altezza={tema.spazio.s} raggio="controllo" />
                </View>
              </View>
            ))}
          </View>
        </View>
      </GruppoSkeleton>
    </Contenitore>
  );
}

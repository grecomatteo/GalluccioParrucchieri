// Campo con suggerimenti (DESIGN.md): un campo di ricerca e sotto le righe che corrispondono, con
// le lettere cercate in oro; prima, tratteggiata, la riga "usa questo nome". Mentre arriva la
// prima risposta, righe skeleton; una risposta nuova non svuota la lista (restano le righe di
// prima finché arriva). Lo screen reader sente quante persone ci sono a ogni risposta.
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Avatar } from '@/components/avatar';
import { Campo, type PropsCampo } from '@/components/campo';
import { ErroreSezione } from '@/components/home/sezione';
import { Icona } from '@/components/icona';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonnaAlMassimo } from '@/theme/scala-sito';

export type Pezzo = { testo: string; evidenza: boolean };

export type Suggerimento = {
  id: string;
  /** Il nome intero, per le iniziali e lo screen reader. */
  nome: string;
  /** Il nome come si scrive, a pezzi: quelli in evidenza in oro. */
  pezzi: Pezzo[];
  sottotitolo: string;
};

export type PropsCampoSuggerimenti = Pick<
  PropsCampo,
  'etichetta' | 'senzaScritta' | 'placeholder' | 'autoFocus' | 'ref' | 'onSubmitEditing'
> & {
  valore: string;
  onCambia: (testo: string) => void;
  /** null finché il testo non basta per cercare: niente lista. */
  suggerimenti: Suggerimento[] | null;
  /** In attesa della prima risposta per questo testo (skeleton al posto della lista vuota). */
  inAttesa: boolean;
  errore: boolean;
  onRiprova: () => void;
  onScegli: (id: string) => void;
  /**
   * La riga tratteggiata sotto il campo: "Usa «Fr» come nome nuovo". Il sottotitolo lo sente solo lo
   * screen reader.
   */
  nuovo?: { titolo: string; sottotitolo: string; onPress: () => void } | null;
  /** Quando non c'è nessuno: "Nessun cliente con questo nome." */
  vuoto: string;
};

export function CampoSuggerimenti({
  valore,
  onCambia,
  suggerimenti,
  inAttesa,
  errore,
  onRiprova,
  onScegli,
  nuovo,
  vuoto,
  ...campo
}: PropsCampoSuggerimenti) {
  const quanti = suggerimenti?.length ?? null;
  const ultimoAnnuncio = useRef<number | null>(null);
  useEffect(() => {
    if (quanti === null || inAttesa || quanti === ultimoAnnuncio.current) return;
    ultimoAnnuncio.current = quanti;
    AccessibilityInfo.announceForAccessibility(
      quanti === 0 ? vuoto : quanti === 1 ? '1 persona trovata' : `${quanti} persone trovate`,
    );
  }, [quanti, inAttesa, vuoto]);

  const appenaArrivata = useAppenaArrivate(suggerimenti);

  let lista: ReactNode = null;
  if (errore && !suggerimenti) {
    lista = <ErroreSezione onRiprova={onRiprova} testID="suggerimenti-errore" />;
  } else if (suggerimenti === null && inAttesa) {
    lista = (
      <GruppoSkeleton etichetta="Ricerca in corso" style={{ gap: tema.spazio.xs }}>
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} altezza={tema.misura.areaToccabileMinima + tema.spazio.s} />
        ))}
      </GruppoSkeleton>
    );
  } else if (suggerimenti && suggerimenti.length === 0) {
    lista = (
      <Testo stile="secondario" testID="suggerimenti-vuoto">
        {vuoto}
      </Testo>
    );
  } else if (suggerimenti) {
    lista = (
      <View
        testID="suggerimenti"
        style={{
          borderRadius: tema.raggio.card,
          borderWidth: 1,
          borderColor: tema.colori.bordo,
          backgroundColor: tema.colori.superficie,
          paddingHorizontal: tema.spazio.m,
          // Una nuova risposta in arrivo: le righe di prima restano, appena attenuate.
          opacity: inAttesa ? tema.opacita.premutoPieno : 1,
        }}
      >
        {suggerimenti.map((s, i) => (
          <RigaSuggerimento
            key={s.id}
            suggerimento={s}
            ultima={i === suggerimenti.length - 1}
            appenaArrivata={appenaArrivata}
            onPress={() => onScegli(s.id)}
          />
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: tema.spazio.s }}>
      <Campo
        {...campo}
        icona="cerca"
        value={valore}
        onChangeText={onCambia}
        autoCorrect={false}
        autoCapitalize="words"
        autoComplete="off"
        returnKeyType="search"
        maxLength={60}
      />
      {/* Prima dei risultati, che cambiano di numero a ogni lettera: sotto si sposterebbe mentre la
          si tocca, e al suo posto arriverebbe un'altra persona. */}
      {nuovo ? (
        <Pressable
          testID="suggerimento-nuovo"
          onPress={nuovo.onPress}
          onKeyDown={spazioSuSito(nuovo.onPress)}
          accessibilityRole="button"
          accessibilityLabel={`${nuovo.titolo}. ${nuovo.sottotitolo}`}
          style={({ pressed }) => ({
            // Bassa: con la tastiera aperta sotto deve restare posto per chi è già cliente.
            flexDirection: 'row',
            alignItems: 'center',
            gap: tema.spazio.s,
            minHeight: tema.misura.areaToccabileMinima,
            paddingHorizontal: tema.spazio.m,
            borderRadius: tema.raggio.controllo,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: tema.colori.bordoForte,
            opacity: pressed ? tema.opacita.premuto : 1,
          })}
        >
          <Icona nome="piu" misura="riga" decorativa />
          <Testo stile="corpo" style={{ flex: 1, minWidth: 0 }}>
            {nuovo.titolo}
          </Testo>
        </Pressable>
      ) : null}
      {lista}
    </View>
  );
}

/** Per quanto (ms) una persona arrivata al posto di un'altra non si può scegliere. */
const attesaTocco = 300;

/**
 * Dice se la persona è arrivata in quel punto della lista da meno di `attesaTocco`: chi stava già
 * toccando mirava a quella di prima. Chi è rimasto al suo posto si sceglie subito.
 */
function useAppenaArrivate(suggerimenti: Suggerimento[] | null): (id: string) => boolean {
  const posti = useRef<readonly string[]>([]);
  const arrivi = useRef<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    const prima = posti.current;
    const adesso = (suggerimenti ?? []).map((s) => s.id);
    if (adesso.length === prima.length && adesso.every((id, n) => id === prima[n])) return;
    const ora = Date.now();
    arrivi.current = new Map(
      adesso.map((id, n) => [id, id === prima[n] ? (arrivi.current.get(id) ?? 0) : ora]),
    );
    posti.current = adesso;
  }, [suggerimenti]);
  return useCallback((id) => Date.now() - (arrivi.current.get(id) ?? 0) < attesaTocco, []);
}

function RigaSuggerimento({
  suggerimento: s,
  ultima,
  appenaArrivata,
  onPress,
}: {
  suggerimento: Suggerimento;
  ultima: boolean;
  appenaArrivata: (id: string) => boolean;
  onPress: () => void;
}) {
  // Con il testo al massimo o lo zoom al 200% resta il nome: tra avatar e freccia si spezzava.
  const soloTesto = useInColonnaAlMassimo();
  // Conta quando il dito si appoggia, non quando si alza. Lo screen reader non passa da qui.
  const daIgnorare = useRef(false);
  return (
    <Pressable
      testID={`suggerimento-${s.id}`}
      onPressIn={() => {
        daIgnorare.current = appenaArrivata(s.id);
      }}
      onPress={() => {
        if (!daIgnorare.current) onPress();
        daIgnorare.current = false;
      }}
      onKeyDown={spazioSuSito(onPress)}
      accessibilityRole="button"
      accessibilityLabel={`${s.nome}, ${s.sottotitolo}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.m,
        minHeight: tema.misura.areaToccabileMinima,
        paddingVertical: tema.spazio.s,
        borderBottomWidth: ultima ? 0 : 1,
        borderBottomColor: tema.colori.bordo,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      {soloTesto ? null : <Avatar nome={s.nome} decorativo misura={tema.misura.avatarPiccolo} />}
      <View style={{ flex: 1, minWidth: 0, gap: tema.spazio.xxs }}>
        <Testo stile="riga">
          {s.pezzi.map((p, i) =>
            p.evidenza ? (
              <Testo key={i} stile="riga" colore="oro">
                {p.testo}
              </Testo>
            ) : (
              p.testo
            ),
          )}
        </Testo>
        <Testo stile="secondario">{s.sottotitolo}</Testo>
      </View>
      {soloTesto ? null : <Icona nome="avanti" colore="testoSecondario" decorativa />}
    </Pressable>
  );
}

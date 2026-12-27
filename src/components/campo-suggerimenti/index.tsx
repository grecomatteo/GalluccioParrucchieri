// Campo con suggerimenti (DESIGN.md): un campo di ricerca e sotto le righe che corrispondono, con
// le lettere cercate in oro; in fondo, tratteggiata, la riga "usa questo nome". Mentre arriva la
// prima risposta, righe skeleton; una risposta nuova non svuota la lista (restano le righe di
// prima finché arriva). Lo screen reader sente quante persone ci sono a ogni risposta.
import { useEffect, useRef, type ReactNode } from 'react';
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
  'etichetta' | 'placeholder' | 'autoFocus' | 'ref' | 'onSubmitEditing'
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
  /** La riga tratteggiata in fondo: "Usa «Fr» come nome nuovo". */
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

  // Prima della prima risposta non si sa quante righe arrivano: la riga "usa questo nome" sotto le
  // sagome si sposterebbe proprio mentre la si tocca, e il tocco andrebbe a un'altra persona.
  const primaRisposta = suggerimenti === null && inAttesa && !errore;

  let lista: ReactNode = null;
  if (errore && !suggerimenti) {
    lista = <ErroreSezione onRiprova={onRiprova} testID="suggerimenti-errore" />;
  } else if (primaRisposta) {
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
      {lista}
      {nuovo && !primaRisposta ? (
        <Pressable
          testID="suggerimento-nuovo"
          onPress={nuovo.onPress}
          onKeyDown={spazioSuSito(nuovo.onPress)}
          accessibilityRole="button"
          accessibilityLabel={`${nuovo.titolo}. ${nuovo.sottotitolo}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: tema.spazio.m,
            minHeight: tema.misura.areaToccabileMinima,
            padding: tema.spazio.m,
            borderRadius: tema.raggio.card,
            borderWidth: 1,
            borderStyle: 'dashed',
            borderColor: tema.colori.bordoForte,
            opacity: pressed ? tema.opacita.premuto : 1,
          })}
        >
          <Avatar nome="+" icona="piu" decorativo misura={tema.misura.avatarPiccolo} />
          <View style={{ flex: 1, minWidth: 0, gap: tema.spazio.xxs }}>
            <Testo stile="riga">{nuovo.titolo}</Testo>
            <Testo stile="secondario">{nuovo.sottotitolo}</Testo>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function RigaSuggerimento({
  suggerimento: s,
  ultima,
  onPress,
}: {
  suggerimento: Suggerimento;
  ultima: boolean;
  onPress: () => void;
}) {
  // Con il testo al massimo o lo zoom al 200% resta il nome: tra avatar e freccia si spezzava.
  const soloTesto = useInColonnaAlMassimo();
  return (
    <Pressable
      testID={`suggerimento-${s.id}`}
      onPress={onPress}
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

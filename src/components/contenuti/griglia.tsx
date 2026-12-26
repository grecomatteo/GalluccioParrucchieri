// La griglia di foto del gestionale (lavori e prodotti): tessere quadrate, la prima è "Aggiungi".
import { useState } from 'react';
import { Pressable, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';

import { Foto } from '@/components/foto';
import { Icona, type NomeIcona } from '@/components/icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { scalaMassimaControlli, useInColonna, useScalaTesto } from '@/theme/scala-sito';

/** Lato (con il testo normale) sotto cui il nome del barbiere e "Nascosto" si taglierebbero. */
const latoMinimo = 100;

/**
 * Tre tessere per riga; due con il testo grande o sui telefoni stretti, quattro dove c'è posto.
 * Si misura il posto vero (`misura`, sulla vista che contiene la griglia): accanto può esserci la
 * barra laterale. Finché non è misurato vale la finestra.
 */
export function useGriglia() {
  const finestra = useWindowDimensions().width;
  const [misurata, setMisurata] = useState<number | null>(null);
  const width = Math.min(misurata ?? finestra, finestra);
  const grande = useInColonna();
  const scala = useScalaTesto();
  const contenuto =
    Math.min(width, tema.larghezza.lettura) - 2 * tema.spazio.margineSchermata + tema.spazio.xs;
  // Per difetto: un decimo di punto in più manderebbe l'ultima tessera fuori dalla riga.
  const latoCon = (colonne: number) =>
    Math.max(0, Math.floor(contenuto / colonne - tema.spazio.xs));
  const colonne =
    grande || latoCon(3) < latoMinimo * scala ? 2 : width >= tema.larghezza.lettura ? 4 : 3;
  return {
    colonne,
    lato: latoCon(colonne),
    misura: (e: LayoutChangeEvent) => setMisurata(e.nativeEvent.layout.width),
  };
}

/** Un'azione nella testata della griglia ("Tipi di taglio"): in riga con i testi. */
export const stileAzioneTestata = {
  alignSelf: 'flex-start',
  maxWidth: '100%',
  paddingHorizontal: 0,
} as const;

const stileTessera = {
  aspectRatio: 1,
  borderRadius: tema.raggio.controllo,
  overflow: 'hidden',
} as const;

export function TesseraAggiungi({
  lato,
  icona,
  etichetta,
  onPress,
}: {
  lato: number;
  icona: NomeIcona;
  /** Per lo screen reader: "Aggiungi una foto". */
  etichetta: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      testID="tessera-aggiungi"
      style={({ pressed }) => ({
        ...stileTessera,
        width: lato,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: tema.colori.oro,
        alignItems: 'center',
        justifyContent: 'center',
        gap: tema.spazio.xxs,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} colore="oro" decorativa />
      <Testo
        stile="secondario"
        colore="oro"
        maxFontSizeMultiplier={scalaMassimaControlli}
        style={{ textAlign: 'center' }}
      >
        Aggiungi
      </Testo>
    </Pressable>
  );
}

export function TesseraFoto({
  lato,
  foto,
  scritta,
  nascosta,
  etichetta,
  onPress,
  testID,
}: {
  lato: number;
  foto: string;
  /** In alto a sinistra sulla foto (il barbiere, il prezzo). */
  scritta: string | null;
  nascosta: boolean;
  etichetta: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      testID={testID}
      style={({ pressed }) => ({
        ...stileTessera,
        width: lato,
        opacity: pressed ? tema.opacita.premutoPieno : 1,
      })}
    >
      <Foto
        percorso={foto}
        larghezza={lato}
        style={nascosta ? { opacity: tema.opacita.disattivato } : undefined}
      />
      <View
        style={{
          position: 'absolute',
          top: tema.spazio.xxs,
          left: tema.spazio.xxs,
          right: tema.spazio.xxs,
          alignItems: 'flex-start',
          gap: tema.spazio.xxs,
        }}
      >
        {scritta ? <Targhetta testo={scritta} /> : null}
        {nascosta ? <Targhetta testo="Nascosto" icona="nascondi" /> : null}
      </View>
    </Pressable>
  );
}

/** Una scritta sopra una foto: ha un fondo pieno suo, così si legge su qualunque foto. */
function Targhetta({ testo, icona }: { testo: string; icona?: NomeIcona }) {
  return (
    <View
      style={{
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.xxs,
        paddingHorizontal: tema.spazio.xs,
        borderRadius: tema.raggio.blocco,
        backgroundColor: tema.colori.sfondo,
      }}
    >
      {icona ? <Icona nome={icona} misura="blocco" colore="testoSecondario" decorativa /> : null}
      <Testo
        stile="bloccoDettaglio"
        numberOfLines={1}
        maxFontSizeMultiplier={scalaMassimaControlli}
        style={{ flexShrink: 1 }}
      >
        {testo}
      </Testo>
    </View>
  );
}

export function GrigliaSkeleton({ lato, quante }: { lato: number; quante: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
      {Array.from({ length: quante }, (_, n) => (
        <Skeleton key={n} larghezza={lato} altezza={lato} raggio="controllo" />
      ))}
    </View>
  );
}

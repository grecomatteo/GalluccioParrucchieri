// Testo, Titolo, Titoletto ed Etichetta: gli unici modi di scrivere nell'app. Stile e colore vengono dal tema.
import { Platform, StyleSheet, Text, useWindowDimensions, type TextProps } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import {
  propsTesto,
  riduzioneTitolo,
  senzaSpaziatura,
  stileTestoRidotto,
  tema,
  useFinestra,
  type NomeColore,
  type NomeStile,
} from '@/theme';
import { letterePerRiga, spazioRigaStretta } from '@/theme/riga-stretta';
import { conScalaDelSito, larghezzaInColonna, scalaTestoSito } from '@/theme/scala-sito';

export type PropsTesto = TextProps & {
  stile?: NomeStile;
  colore?: NomeColore;
  /** Cifre tutte della stessa larghezza: orari, prezzi e contatori restano in colonna. */
  cifreFisse?: boolean;
};

const coloreDiBase: Partial<Record<NomeStile, NomeColore>> = {
  secondario: 'testoSecondario',
  etichetta: 'testoSecondario',
};

export function Testo(props: PropsTesto) {
  // Solo gli stili con la riga più bassa del font seguono la dimensione del testo di sistema.
  return Platform.OS !== 'web' && conRigaStretta(props.stile ?? 'corpo') ? (
    <TestoRigaStretta {...props} />
  ) : (
    <TestoSemplice {...props} />
  );
}

function conRigaStretta(stile: NomeStile): boolean {
  return letterePerRiga(tema.testo[stile].stile, Platform.OS) !== null;
}

/** Titoli e numeri su iPhone e Android: con lo spazio che serve perché le lettere non si taglino. */
function TestoRigaStretta({ style, ...props }: PropsTesto) {
  const { fontScale } = useWindowDimensions();
  const { stile = 'corpo' } = props;
  const tetto = props.maxFontSizeMultiplier ?? tema.testo[stile].scalaMassima;
  const scala =
    props.allowFontScaling === false ? 1 : tetto ? Math.min(fontScale, tetto) : fontScale;
  const finale = { ...tema.testo[stile].stile, ...StyleSheet.flatten(style) };
  return (
    <TestoSemplice {...props} style={[style, spazioRigaStretta(finale, Platform.OS, scala)]} />
  );
}

function TestoSemplice({ stile = 'corpo', colore, cifreFisse, style, ...props }: PropsTesto) {
  const { style: stileTesto, maxFontSizeMultiplier } = propsTesto(stile);
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      // Un'intestazione è di secondo livello se non dice altro: di primo, sul sito, c'è solo il
      // titolo della schermata (senza livello react-native-web scrive un `h1`).
      {...(props.accessibilityRole === 'header' && ariaSito({ 'aria-level': 2 }))}
      {...props}
      style={conScalaDelSito(
        [
          stileTesto,
          { color: tema.colori[colore ?? coloreDiBase[stile] ?? 'testo'] },
          cifreFisse && { fontVariant: ['tabular-nums'] },
          style,
        ],
        props.maxFontSizeMultiplier ?? maxFontSizeMultiplier,
      )}
    />
  );
}

/** Scritta piccola in maiuscolo sopra un titolo o un gruppo. Una per gruppo. */
export function Etichetta({ style, ...props }: Omit<PropsTesto, 'stile'>) {
  // Con lo zoom al 200%, o con il testo molto grande su un telefono, la spaziatura larga spezzava
  // "appuntamento" a metà: lì si toglie.
  const { larghezza, scalaTesto } = useFinestra();
  const scala = Math.max(Platform.OS === 'web' ? scalaTestoSito : scalaTesto, 1);
  const stretta = larghezza !== null && larghezza / scala < larghezzaInColonna;
  return <Testo {...props} stile="etichetta" style={[stretta && senzaSpaziatura, style]} />;
}

/**
 * Il nome di un gruppo di righe o di campi, scritto come si parla: "Prenotare", "Già conclusi".
 * È un'intestazione, così lo screen reader ci salta. Il maiuscoletto (`Etichetta`) resta una scritta
 * sola, sopra il titolo della schermata o sulla card oro.
 */
export function Titoletto(props: Omit<PropsTesto, 'stile'>) {
  return <Testo accessibilityRole="header" {...props} stile="riga" />;
}

const stiliTitolo = { xl: 'titoloXl', l: 'titoloL', m: 'titoloM', s: 'titoloS' } as const;

export type PropsTitolo = Omit<PropsTesto, 'stile' | 'children'> & {
  livello?: keyof typeof stiliTitolo;
  /** Punti occupati accanto al titolo nella stessa riga (un avatar): restano meno per le parole. */
  accanto?: number;
  /** Il testo come si legge, non in maiuscolo: il maiuscolo lo fa lo stile. */
  children: string;
};

/**
 * Titolo con il punto (o il punto interrogativo) finale in oro, come in "Cosa facciamo?".
 * Lo screen reader lo legge come intestazione e per intero. Sul sito i titoli di schermata
 * (`xl`, `l`, `m`) sono intestazioni di primo livello, quelli di sezione (`s`) di secondo.
 */
export function Titolo({
  livello = 'm',
  accanto = 0,
  children,
  colore,
  style,
  ...props
}: PropsTitolo) {
  const stile = stiliTitolo[livello];
  const finale = /[.?!]$/.test(children) ? children.slice(-1) : '';
  const corpo = finale ? children.slice(0, -1) : children;
  // Su uno schermo stretto, o con il testo di sistema ingrandito, la parola più lunga non deve
  // uscire dallo schermo né andare a capo a metà: il titolo si rimpicciolisce quanto basta.
  const { larghezza, scalaTesto } = useFinestra();
  const { scalaMassima } = tema.testo[stile];
  const scala = Math.min(
    Platform.OS === 'web' ? scalaTestoSito : scalaTesto,
    scalaMassima ?? Number.POSITIVE_INFINITY,
  );
  const fattore =
    larghezza === null
      ? 1
      : riduzioneTitolo(
          children,
          tema.testo[stile].stile.fontSize ?? 0,
          larghezza - 2 * tema.spazio.margineSchermata - accanto,
          scala,
        );
  // Anche rimpicciolito è alto quanto una riga intera: in agenda "Mercoledì 9 dic." è più stretto di
  // "Giovedì 10 dic." e, cambiando giorno, tutto quello che c'è sotto si spostava di qualche punto.
  const altezzaMinima = (tema.testo[stile].stile.lineHeight ?? 0) * scala;
  return (
    <Testo
      accessibilityRole="header"
      {...ariaSito({ 'aria-level': livello === 's' ? 2 : 1 })}
      {...props}
      stile={stile}
      colore={colore}
      style={[
        fattore < 1 && [stileTestoRidotto(stile, fattore), { minHeight: altezzaMinima }],
        style,
      ]}
    >
      {corpo}
      {finale ? (
        // Sul fondo oro il punto oro sparirebbe: lì prende il colore del titolo.
        <Text style={{ color: colore === 'suOro' ? tema.colori.suOro : tema.colori.oro }}>
          {finale}
        </Text>
      ) : null}
    </Testo>
  );
}

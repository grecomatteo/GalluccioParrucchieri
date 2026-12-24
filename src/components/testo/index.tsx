// Testo, Titolo ed Etichetta: gli unici modi di scrivere nell'app. Stile e colore vengono dal tema.
import { Platform, Text, type TextProps } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { conScalaDelSito, larghezzaInColonna, scalaTestoSito } from '@/theme/scala-sito';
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

export function Testo({ stile = 'corpo', colore, cifreFisse, style, ...props }: PropsTesto) {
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
  // Con lo zoom al 200% la spaziatura larga spezzava "appuntamento" a metà: lì si toglie.
  const { larghezza } = useFinestra();
  const stretta = larghezza !== null && larghezza < larghezzaInColonna;
  return <Testo {...props} stile="etichetta" style={[stretta && senzaSpaziatura, style]} />;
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
  const fattore =
    larghezza === null
      ? 1
      : riduzioneTitolo(
          children,
          tema.testo[stile].stile.fontSize ?? 0,
          larghezza - 2 * tema.spazio.margineSchermata - accanto,
          Math.min(
            Platform.OS === 'web' ? scalaTestoSito : scalaTesto,
            scalaMassima ?? Number.POSITIVE_INFINITY,
          ),
        );
  return (
    <Testo
      accessibilityRole="header"
      {...ariaSito({ 'aria-level': livello === 's' ? 2 : 1 })}
      {...props}
      stile={stile}
      colore={colore}
      style={[
        spazioPerGliAccenti(stile, fattore),
        fattore < 1 && stileTestoRidotto(stile, fattore),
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

/**
 * Su Android un'interlinea più bassa della misura taglia la parte alta delle lettere accentate
 * maiuscole ("È"): si dà al testo lo spazio che manca sopra e lo si toglie fuori, così
 * l'ingombro resta quello voluto.
 */
function spazioPerGliAccenti(stile: NomeStile, fattore = 1) {
  if (Platform.OS !== 'android') return undefined;
  const { fontSize = 0, lineHeight } = tema.testo[stile].stile;
  const mancante =
    lineHeight === undefined
      ? 0
      : Math.ceil(Math.floor(fontSize * fattore) - Math.floor(lineHeight * fattore));
  return mancante > 0 ? { paddingTop: mancante, marginTop: -mancante } : undefined;
}

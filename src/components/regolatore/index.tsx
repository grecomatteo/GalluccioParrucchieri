// Regolatore: un numero che si cambia a passi con "−" e "+", oppure scrivendolo. Sotto ci sono
// il campo dell'ora (passi di 5 o 15 minuti, fino a 24:00) e il campo della durata (passi di 5).
// Componente proprio del design system, uguale su telefono e sito: i selettori nativi non ci
// sono sul sito, che il proprietario usa dal computer.
//
// Un contorno con tre pezzi, ognuno con il suo anello del fuoco sul sito: "−", il valore, "+". Il valore
// si scrive a mano ("930" diventa 9:30); quando si esce dal campo il testo si rilegge: se non è un
// valore, torna quello di prima e sotto compare il perché; se è fuori dai limiti o dal passo si
// sistema e lo si dice. Mai un cambio in silenzio. Tenendo premuto "+" o "−" il valore scorre.
// Sul sito le frecce su e giù della tastiera fanno un passo, come in un campo numerico.
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { useSottoFermo } from '@/components/campo/sotto-fermo';
import { IconaPrimaRiga, Icona } from '@/components/icona';
import type { StatoPressione } from '@/components/stato-pressione';
import { Testo } from '@/components/testo';
import { stileCampo, tema } from '@/theme';
import {
  conScalaDelSito,
  larghezzaInColonna,
  scalaMassimaControlli,
  useScalaTesto,
} from '@/theme/scala-sito';

import {
  aPasso,
  arrotonda,
  durataPerEsteso,
  leggiDurata,
  leggiOra,
  minutiGiorno,
  testoDurata,
  testoOra,
} from './valori';

export * from './valori';

/** Dopo quanto, tenendo premuto, il valore comincia a scorrere; poi un passo ogni `ripetizione`. */
export const attesaRipetizione = 400;
export const ripetizione = 90;

/**
 * Quanto è largo il valore più lungo, in multipli della misura del testo: "24:00" circa 3,2,
 * "7 h 45 min" circa 5,2.
 */
export const larghezzaValoreInTesti = { ora: 3.2, durata: 5.2 } as const;
export type TipoRegolatore = keyof typeof larghezzaValoreInTesti;

/** Quanto è largo il valore, con il testo di sistema (cresce fino al 200%, come i controlli). */
function larghezzaValore(tipo: TipoRegolatore, scala: number): number {
  const misura = tema.testo.riga.stile.fontSize ?? 0;
  const crescita = Math.min(Math.max(scala, 1), scalaMassimaControlli);
  return Math.ceil(misura * larghezzaValoreInTesti[tipo] * crescita);
}

/**
 * La larghezza sotto la quale un regolatore non sta: "−" e "+" da 44 e il valore. Per mettere due
 * regolatori affiancati (le fasce "dalle – alle") si usa come `flexBasis` in una riga con
 * `flexWrap`: con il testo grande vanno uno sotto l'altro invece di tagliare l'ora.
 */
export function useLarghezzaRegolatore(tipo: TipoRegolatore = 'ora'): number {
  const scala = useScalaTesto();
  return (
    tema.misura.areaToccabileMinima * 2 + tema.spazio.xxs * 2 + 2 + larghezzaValore(tipo, scala)
  );
}

export type PropsRegolatore = {
  etichetta: string;
  valore: number;
  /**
   * Il valore nuovo. Chi usa il campo lo accetta sempre: un limite ("Alle" dopo "Dalle") si dà con
   * `minimo` e `massimo`, così "+" e "−" si spengono al limite invece di non fare niente.
   */
  onCambia: (valore: number) => void;
  passo: number;
  minimo: number;
  massimo: number;
  /** Il valore come si legge nel campo ("9:30", "45 min"). */
  scrivi: (valore: number) => string;
  /** Il testo scritto a mano, letto; null se non è un valore. */
  leggi: (testo: string) => number | null;
  /** Il valore per lo screen reader ("45 minuti"); di partenza come `scrivi`. */
  perEsteso?: (valore: number) => string;
  /** Quale valore contiene, per la larghezza minima. Di partenza l'ora. */
  tipo?: TipoRegolatore;
  /** Il passo a parole, per i nomi dei pulsanti: "Meno 15 minuti". */
  nomePasso: string;
  /** Come si scrive un valore giusto, per l'avviso: "Scrivi un'ora come 9:30." */
  esempio: string;
  aiuto?: string;
  /**
   * false quando il nome è già scritto accanto (la casella di un barbiere con la sua durata): la
   * scritta sopra non c'è, lo screen reader lo legge comunque.
   */
  etichettaVisibile?: boolean;
  /** Errore che arriva da fuori (per esempio dal server); vince sull'avviso del campo. */
  errore?: string | null;
  disattivato?: boolean;
  testID?: string;
};

export function Regolatore({
  etichetta,
  valore,
  onCambia,
  passo,
  minimo,
  massimo,
  scrivi,
  leggi,
  perEsteso = scrivi,
  tipo = 'ora',
  nomePasso,
  esempio,
  aiuto,
  etichettaVisibile = true,
  errore: erroreAdesso,
  disattivato = false,
  testID,
}: PropsRegolatore) {
  // Il testo mentre si scrive; null quando il campo mostra il valore.
  const [scritto, setScritto] = useState<string | null>(null);
  const [avvisoAdesso, setAvviso] = useState<string | null>(null);
  const [attivo, setAttivo] = useState(false);
  // Mentre si tiene premuto, il valore dell'ultimo passo: chi usa il campo può non aver ancora
  // ridisegnato con il valore nuovo. Ogni tocco singolo riparte invece dal valore ricevuto.
  const ultimo = useRef(valore);

  // iPhone non legge da solo il testo sotto il campo quando cambia: si annuncia (come AvvisoInLinea).
  const daAnnunciare = erroreAdesso ?? avvisoAdesso;
  useEffect(() => {
    if (daAnnunciare && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(daAnnunciare);
    }
  }, [daAnnunciare]);

  /** Un passo da `base`; false se si era già al limite (lo scorrimento si ferma). */
  function passa(direzione: 1 | -1, base: number = valore): boolean {
    const nuovo = aPasso(base, passo, direzione, minimo, massimo);
    if (nuovo === base) return false;
    ultimo.current = nuovo;
    setAvviso(null);
    setScritto(null);
    onCambia(nuovo);
    return true;
  }

  /** Le frecce del sito: se si sta scrivendo, il passo parte dal valore scritto, non da quello di prima. */
  function passaDaTastiera(direzione: 1 | -1) {
    const letto = scritto === null ? null : leggi(scritto);
    const base =
      letto === null ? valore : Math.min(massimo, Math.max(minimo, arrotonda(letto, passo)));
    passa(direzione, base);
  }

  function conferma() {
    if (scritto === null) return;
    const testo = scritto;
    setScritto(null);
    const letto = leggi(testo);
    if (letto === null) {
      setAvviso(`${esempio} Resta ${scrivi(valore)}.`);
      return;
    }
    const dentro = Math.min(massimo, Math.max(minimo, letto));
    const sistemato = Math.min(massimo, Math.max(minimo, arrotonda(dentro, passo)));
    if (letto > massimo) setAvviso(`Il massimo è ${scrivi(massimo)}.`);
    else if (letto < minimo) setAvviso(`Il minimo è ${scrivi(minimo)}.`);
    else if (sistemato !== letto)
      setAvviso(`Arrotondato a ${scrivi(sistemato)}: passi di ${nomePasso}.`);
    else setAvviso(null);
    if (sistemato !== valore) onCambia(sistemato);
  }

  // L'avviso che nasce uscendo dal campo aspetta la fine del tocco: non sposta quello che si preme.
  const [{ errore, avviso }, trattieni] = useSottoFermo({
    errore: erroreAdesso,
    avviso: avvisoAdesso,
  });
  const sotto = errore ?? avviso ?? aiuto;
  const coloreBordo = errore ? 'pericolo' : attivo ? 'testo' : 'bordoForte';
  const valoreScritto = scrivi(valore);
  // Sotto i 240 punti (lo zoom del browser al 200%) il valore non sta accanto ai due pulsanti da
  // 44: va sopra, a tutta larghezza, con "−" e "+" sotto ai due lati. Mai "+" fuori dallo schermo
  // né il valore tagliato.
  const strettissimo = useWindowDimensions().width < larghezzaInColonna;
  const larghezzaPiena = larghezzaValore(tipo, useScalaTesto());
  const minimoValore = strettissimo ? 0 : larghezzaPiena;
  const pulsanteMeno = (
    <PulsantePasso
      icona="meno"
      etichetta={`Meno ${nomePasso}, ${etichetta}`}
      fermo={disattivato || valore <= minimo}
      onPasso={(continua) => passa(-1, continua ? ultimo.current : valore)}
    />
  );
  const campoValore = (
    <TextInput
      testID={testID ? `${testID}-valore` : undefined}
      value={scritto ?? valoreScritto}
      onChangeText={(testo) => {
        setScritto(testo);
        setAvviso(null);
        // Un valore già giusto (dentro i limiti e sul passo) arriva subito a chi usa il campo:
        // "Salva" sopra la tastiera non toglie il fuoco al campo, quindi senza questo
        // partirebbe il valore di prima. Il resto (arrotondamenti, avvisi) all'uscita.
        const letto = leggi(testo);
        if (
          letto !== null &&
          letto >= minimo &&
          letto <= massimo &&
          arrotonda(letto, passo) === letto &&
          letto !== valore
        ) {
          ultimo.current = letto;
          onCambia(letto);
        }
      }}
      onFocus={() => setAttivo(true)}
      onBlur={() => {
        setAttivo(false);
        trattieni();
        conferma();
      }}
      onSubmitEditing={conferma}
      onKeyPress={(evento) => {
        // Solo il sito manda le frecce; sul telefono la tastiera non le ha. Senza
        // preventDefault il cursore salterebbe all'inizio o alla fine del testo.
        const tasto = evento.nativeEvent.key;
        if (tasto !== 'ArrowUp' && tasto !== 'ArrowDown') return;
        evento.preventDefault?.();
        passaDaTastiera(tasto === 'ArrowUp' ? 1 : -1);
      }}
      accessibilityLabel={etichetta}
      accessibilityValue={{ text: perEsteso(valore) }}
      accessibilityHint={sotto ?? undefined}
      aria-disabled={disattivato}
      {...ariaSito({ 'aria-invalid': Boolean(errore) })}
      editable={!disattivato}
      selectTextOnFocus
      keyboardType="numbers-and-punctuation"
      returnKeyType="done"
      placeholderTextColor={tema.colori.testoTenue}
      selectionColor={tema.colori.oro}
      cursorColor={tema.colori.oro}
      keyboardAppearance="dark"
      maxFontSizeMultiplier={scalaMassimaControlli}
      style={[
        conScalaDelSito(stileCampo('riga'), scalaMassimaControlli),
        {
          flex: strettissimo ? undefined : 1,
          minWidth: minimoValore,
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
          color: tema.colori.testo,
          paddingVertical: tema.spazio.xs,
          paddingHorizontal: 0,
          borderRadius: tema.raggio.blocco,
        },
      ]}
    />
  );
  const pulsantePiu = (
    <PulsantePasso
      icona="piu"
      etichetta={`Più ${nomePasso}, ${etichetta}`}
      fermo={disattivato || valore >= massimo}
      onPasso={(continua) => passa(1, continua ? ultimo.current : valore)}
    />
  );

  return (
    <View
      testID={testID}
      style={{ gap: tema.spazio.xs, opacity: disattivato ? tema.opacita.disattivato : 1 }}
    >
      {etichettaVisibile ? (
        <Testo stile="secondario" colore="testo" aria-hidden>
          {etichetta}
        </Testo>
      ) : null}
      {/* Un solo contorno con "−", il valore e "+" dentro: due campi stanno affiancati anche su un
          telefono stretto (le fasce "dalle – alle"). Sul sito l'anello del fuoco gira intorno al
          pezzo attivo. */}
      <View
        testID="regolatore-contorno"
        style={{
          flexDirection: strettissimo ? 'column' : 'row',
          alignItems: 'stretch',
          minHeight: tema.misura.campo,
          borderRadius: tema.raggio.controllo,
          borderWidth: 1,
          borderColor: tema.colori[coloreBordo],
          backgroundColor: tema.colori.superficie,
          padding: tema.spazio.xxs,
        }}
      >
        {strettissimo ? (
          <>
            {campoValore}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {pulsanteMeno}
              {pulsantePiu}
            </View>
          </>
        ) : (
          <>
            {pulsanteMeno}
            {campoValore}
            {pulsantePiu}
          </>
        )}
      </View>
      {sotto ? (
        <View
          accessible
          accessibilityRole={errore ? 'alert' : undefined}
          accessibilityLiveRegion={errore ? 'assertive' : 'polite'}
          aria-live={errore ? 'assertive' : 'polite'}
          style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'flex-start' }}
        >
          {errore || avviso ? (
            <IconaPrimaRiga
              accanto="secondario"
              nome={errore ? 'errore' : 'informazione'}
              colore={errore ? 'pericolo' : 'testoSecondario'}
              decorativa
            />
          ) : null}
          <Testo stile="secondario" colore={errore ? 'pericolo' : undefined} style={{ flex: 1 }}>
            {sotto}
          </Testo>
        </View>
      ) : null}
    </View>
  );
}

function PulsantePasso({
  icona,
  etichetta,
  fermo,
  onPasso,
}: {
  icona: 'meno' | 'piu';
  etichetta: string;
  fermo: boolean;
  /**
   * Fa un passo; false se il valore era già al limite (lo scorrimento si ferma). `continua` è
   * vero per i passi dopo il primo, tenendo premuto.
   */
  onPasso: (continua: boolean) => boolean;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ferma = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => ferma, []);
  const scorri = () => {
    timer.current = setTimeout(() => {
      if (onPasso(true)) scorri();
      else ferma();
    }, ripetizione);
  };
  return (
    <Pressable
      testID={`passo-${icona}`}
      onPress={() => onPasso(false)}
      onLongPress={() => {
        if (onPasso(false)) scorri();
      }}
      delayLongPress={attesaRipetizione}
      onPressOut={ferma}
      disabled={fermo}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={fermo}
      style={(stato: StatoPressione) => ({
        width: tema.misura.areaToccabileMinima,
        minHeight: tema.misura.areaToccabileMinima,
        borderRadius: tema.raggio.blocco,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: stato.hovered && !fermo ? tema.colori.superficieAlta : 'transparent',
        opacity: fermo ? tema.opacita.disattivato : stato.pressed ? tema.opacita.premuto : 1,
      })}
    >
      <Icona nome={icona} colore="testo" decorativa />
    </Pressable>
  );
}

type PropsCampoConPasso = Omit<
  PropsRegolatore,
  | 'scrivi'
  | 'leggi'
  | 'perEsteso'
  | 'tipo'
  | 'nomePasso'
  | 'esempio'
  | 'passo'
  | 'minimo'
  | 'massimo'
>;

/**
 * Ora del giorno in minuti dalla mezzanotte, da 0:00 a 24:00 (la fine di una fascia), a passi di
 * 15 minuti (orari e chiusure) o di 5 (un appuntamento segnato a mano).
 */
export function CampoOra({
  passo = 15,
  minimo = 0,
  massimo = minutiGiorno,
  ...props
}: PropsCampoConPasso & { passo?: 5 | 15; minimo?: number; massimo?: number }) {
  return (
    <Regolatore
      {...props}
      passo={passo}
      minimo={minimo}
      massimo={massimo}
      scrivi={testoOra}
      leggi={leggiOra}
      nomePasso={`${passo} minuti`}
      esempio="Scrivi l’ora come 9:30."
    />
  );
}

/** Durata in minuti, a passi di 5, da 5 a 480 come nel database (`servizi.durata_minuti`). */
export function CampoDurata({
  minimo = 5,
  massimo = 480,
  ...props
}: PropsCampoConPasso & { minimo?: number; massimo?: number }) {
  return (
    <Regolatore
      {...props}
      passo={5}
      minimo={minimo}
      massimo={massimo}
      scrivi={testoDurata}
      leggi={leggiDurata}
      perEsteso={durataPerEsteso}
      tipo="durata"
      nomePasso="5 minuti"
      esempio="Scrivi i minuti, come 45, oppure 1 h 30."
    />
  );
}

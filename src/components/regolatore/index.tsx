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
import { Pressable, TextInput, View, type PressableStateCallbackType } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { conScalaDelSito, scalaMassimaControlli, useScalaTesto } from '@/theme/scala-sito';
import { propsTesto, tema } from '@/theme';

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

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

/** Dopo quanto, tenendo premuto, il valore comincia a scorrere; poi un passo ogni `ripetizione`. */
export const attesaRipetizione = 400;
export const ripetizione = 90;

/** Il valore più lungo ("24:00", "45 min") è largo circa tre volte la misura del testo. */
const larghezzaValoreInTesti = 3.2;

/** Quanto è largo il valore, con il testo di sistema (cresce fino al 200%, come i controlli). */
function larghezzaValore(scala: number): number {
  const misura = tema.testo.riga.stile.fontSize ?? 0;
  return Math.ceil(
    misura * larghezzaValoreInTesti * Math.min(Math.max(scala, 1), scalaMassimaControlli),
  );
}

/**
 * La larghezza sotto la quale un regolatore non sta: "−" e "+" da 44 e il valore. Per mettere due
 * regolatori affiancati (le fasce "dalle – alle") si usa come `flexBasis` in una riga con
 * `flexWrap`: con il testo grande vanno uno sotto l'altro invece di tagliare l'ora.
 */
export function useLarghezzaRegolatore(): number {
  const scala = useScalaTesto();
  return tema.misura.areaToccabileMinima * 2 + tema.spazio.xxs * 2 + 2 + larghezzaValore(scala);
}

export type PropsRegolatore = {
  etichetta: string;
  valore: number;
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
  /** Il passo a parole, per i nomi dei pulsanti: "Meno 15 minuti". */
  nomePasso: string;
  /** Come si scrive un valore giusto, per l'avviso: "Scrivi un'ora come 9:30." */
  esempio: string;
  aiuto?: string;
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
  nomePasso,
  esempio,
  aiuto,
  errore,
  disattivato = false,
  testID,
}: PropsRegolatore) {
  // Il testo mentre si scrive; null quando il campo mostra il valore.
  const [scritto, setScritto] = useState<string | null>(null);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [attivo, setAttivo] = useState(false);
  // Il valore più recente, anche tra un passo e l'altro mentre si tiene premuto (prima che chi usa
  // il campo abbia ridisegnato con il valore nuovo).
  const ultimo = useRef(valore);
  useEffect(() => {
    ultimo.current = valore;
  }, [valore]);

  function passa(direzione: 1 | -1): boolean {
    const nuovo = aPasso(ultimo.current, passo, direzione, minimo, massimo);
    if (nuovo === ultimo.current) return false;
    ultimo.current = nuovo;
    setAvviso(null);
    setScritto(null);
    onCambia(nuovo);
    return true;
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

  const sotto = errore ?? avviso ?? aiuto;
  const coloreBordo = errore ? 'pericolo' : attivo ? 'testo' : 'bordoForte';
  const valoreScritto = scrivi(valore);
  const minimoValore = larghezzaValore(useScalaTesto());

  return (
    <View
      testID={testID}
      style={{ gap: tema.spazio.xs, opacity: disattivato ? tema.opacita.disattivato : 1 }}
    >
      <Testo stile="secondario" colore="testo" aria-hidden>
        {etichetta}
      </Testo>
      {/* Un solo contorno con "−", il valore e "+" dentro: due campi stanno affiancati anche su un
          telefono stretto (le fasce "dalle – alle"). Sul sito l'anello del fuoco gira intorno al
          pezzo attivo. */}
      <View
        testID="regolatore-contorno"
        style={{
          flexDirection: 'row',
          alignItems: 'stretch',
          minHeight: tema.misura.campo,
          borderRadius: tema.raggio.controllo,
          borderWidth: 1,
          borderColor: tema.colori[coloreBordo],
          backgroundColor: tema.colori.superficie,
          padding: tema.spazio.xxs,
        }}
      >
        <PulsantePasso
          icona="meno"
          etichetta={`Meno ${nomePasso}, ${etichetta}`}
          fermo={disattivato || valore <= minimo}
          onPasso={() => passa(-1)}
        />
        <TextInput
          testID={testID ? `${testID}-valore` : undefined}
          value={scritto ?? valoreScritto}
          onChangeText={(testo) => {
            setScritto(testo);
            setAvviso(null);
          }}
          onFocus={() => setAttivo(true)}
          onBlur={() => {
            setAttivo(false);
            conferma();
          }}
          onSubmitEditing={conferma}
          onKeyPress={({ nativeEvent }) => {
            // Solo il sito manda le frecce; sul telefono la tastiera non le ha.
            if (nativeEvent.key === 'ArrowUp') passa(1);
            if (nativeEvent.key === 'ArrowDown') passa(-1);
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
            conScalaDelSito(propsTesto('riga').style, scalaMassimaControlli),
            {
              flex: 1,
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
        <PulsantePasso
          icona="piu"
          etichetta={`Più ${nomePasso}, ${etichetta}`}
          fermo={disattivato || valore >= massimo}
          onPasso={() => passa(1)}
        />
      </View>
      {sotto ? (
        <View
          accessible
          accessibilityRole={errore ? 'alert' : undefined}
          accessibilityLiveRegion={errore ? 'assertive' : 'polite'}
          style={{ flexDirection: 'row', gap: tema.spazio.xs, alignItems: 'center' }}
        >
          {errore || avviso ? (
            <Icona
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
  /** Fa un passo; false se il valore era già al limite (lo scorrimento si ferma). */
  onPasso: () => boolean;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ferma = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => ferma, []);
  const scorri = () => {
    timer.current = setTimeout(() => {
      if (onPasso()) scorri();
      else ferma();
    }, ripetizione);
  };
  return (
    <Pressable
      testID={`passo-${icona}`}
      onPress={onPasso}
      onLongPress={() => {
        onPasso();
        scorri();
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
  'scrivi' | 'leggi' | 'perEsteso' | 'nomePasso' | 'esempio' | 'passo' | 'minimo' | 'massimo'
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
      esempio="Scrivi l'ora come 9:30."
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
      nomePasso="5 minuti"
      esempio="Scrivi i minuti, come 45, oppure 1 h 30."
    />
  );
}

// Intestazione dell'agenda (schermate 22, 23 e 25): il giorno o la settimana come titolo, il
// conteggio degli appuntamenti, frecce per il giorno (o la settimana) prima e dopo, "Oggi" per
// tornarci, segmenti delle viste. Sul telefono in verticale
// sotto ci sono anche la striscia dei giorni e le pillole dei barbieri.
import { Intestazione } from '@/components/intestazione';
import { type ReactNode } from 'react';
import { View } from 'react-native';

import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { Pillola } from '@/components/pillola';
import { PulsanteIcona } from '@/components/pulsante-icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { conMeseBreve, settimanaDi, titoloGiorno, titoloSettimana } from '@/lib/gestionale/giorni';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

import { StrisciaGiorni } from './striscia-giorni';

/** Fino a questa scala del testo il titolo sta su una riga sola. */
const scalaSuUnaRiga = 1.3;

export type PropsTestataAgenda = {
  giorno: string;
  oggi: string | null;
  /** Appuntamenti del giorno; `null` mentre si leggono, `undefined` senza conteggio: la lettura è
   * fallita (l'errore è già nella sezione sotto) o sarebbe il totale di un barbiere solo. */
  quanti: number | null | undefined;
  /** Il conteggio è di appuntamenti annullati ("2 annullati"). */
  annullati?: boolean;
  onGiorno: (giorno: string) => void;
  onSposta: (verso: -1 | 1) => void;
  /** Telefono in verticale: striscia dei giorni sotto il titolo. */
  compatta: boolean;
  /** Vista "Settimana": titolo con la settimana e frecce di sette giorni. */
  settimana?: boolean;
  /** I segmenti delle viste, sotto il conteggio. */
  viste?: ReactNode;
};

export function TestataAgenda({
  giorno,
  oggi,
  quanti,
  annullati = false,
  onGiorno,
  onSposta,
  compatta,
  settimana = false,
  viste = null,
}: PropsTestataAgenda) {
  const giorni = settimana ? settimanaDi(giorno) : null;
  const eOggi = giorni ? oggi !== null && giorni.includes(oggi) : giorno === oggi;
  // L'anno si dice solo se non è quello di oggi: scorrendo o con le frecce si può andare lontano.
  const ultimo = giorni?.at(-1) ?? giorno;
  const anno =
    oggi === null || oggi.slice(0, 4) === ultimo.slice(0, 4) ? '' : ` ${ultimo.slice(0, 4)}`;
  const esteso = `${giorni ? titoloSettimana(giorni) : titoloGiorno(giorno)}${anno}`;
  // Lo spazio che non si spezza fa stare il titolo su una riga: se non ci sta si rimpicciolisce. Sul
  // telefono il mese è la sigla, e l'agenda resta alta quanto prima. Con il testo ingrandito invece il
  // titolo cresce come gli altri, va a capo e dice il mese per intero.
  const ingrandito = useScalaTesto() > scalaSuUnaRiga;
  const titolo = ingrandito
    ? `${esteso}.`
    : `${compatta ? conMeseBreve(giorni ?? [giorno]) + anno : esteso}.`.replace(/ /g, '\u00a0');
  const passo = settimana ? 'Settimana' : 'Giorno';
  const conteggio =
    typeof quanti === 'number'
      ? [eOggi ? (giorni ? 'Questa settimana' : 'Oggi') : null, testoConteggio(quanti, annullati)]
          .filter(Boolean)
          .join(', ')
      : null;
  useAnnuncioSuIphone(conteggio);
  return (
    <View style={{ gap: tema.spazio.s }}>
      <Intestazione titolo={titolo} etichetta={esteso} />
      {/* Conteggio a sinistra, comandi a destra; con il testo grande i comandi vanno sotto. */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          columnGap: tema.spazio.s,
        }}
      >
        {quanti === undefined ? null : quanti === null ? (
          <Skeleton larghezza="40%" altezza={tema.testo.secondario.stile.fontSize ?? 0} />
        ) : (
          <Testo stile="secondario" accessibilityLiveRegion="polite">
            {conteggio}
          </Testo>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' }}>
          {oggi && !eOggi ? (
            <Pillola titolo="Oggi" onPress={() => onGiorno(oggi)} testID="agenda-oggi" />
          ) : null}
          <PulsanteIcona
            icona="indietro"
            etichetta={`${passo} prima`}
            onPress={() => onSposta(-1)}
            testID="agenda-indietro"
          />
          <PulsanteIcona
            icona="avanti"
            etichetta={`${passo} dopo`}
            onPress={() => onSposta(1)}
            testID="agenda-avanti"
          />
        </View>
      </View>
      {viste}
      {compatta ? <StrisciaGiorni giorno={giorno} oggi={oggi} onGiorno={onGiorno} /> : null}
    </View>
  );
}

function testoConteggio(quanti: number, annullati: boolean): string {
  if (annullati) return quanti === 1 ? '1 annullato' : `${quanti} annullati`;
  return quanti === 1 ? '1 appuntamento' : `${quanti} appuntamenti`;
}

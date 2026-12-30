// Azioni con icona e scritta in fila: Chiama, WhatsApp, Sposta, Annulla. Nel dettaglio di un
// appuntamento e nella scheda del cliente.
import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Icona, type NomeIcona } from '@/components/icona';
import { Marchio } from '@/components/marchio';
import type { StatoPressione } from '@/components/stato-pressione';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

/** Le tessere in fila; con il testo grande una per riga, così "WhatsApp" non si taglia. */
export function RigaAzioni({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>{children}</View>
  );
}

/** Sotto questa larghezza quattro tessere in fila non ci stanno: due per riga, tutte uguali. */
const larghezzaPerQuattro =
  tema.misura.tesseraIcona * 4 + tema.spazio.xs * 3 + tema.spazio.margineSchermata * 2;

export function TesseraAzione({
  titolo,
  icona,
  marchio = false,
  etichetta,
  pericolo = false,
  disattivato = false,
  onPress,
  testID,
}: {
  titolo: string;
  icona?: NomeIcona;
  marchio?: boolean;
  etichetta: string;
  pericolo?: boolean;
  disattivato?: boolean;
  onPress?: () => void;
  testID: string;
}) {
  const grande = useInColonna();
  const stretta = useWindowDimensions().width < larghezzaPerQuattro;
  const spento = disattivato || !onPress;
  const colore = pericolo ? 'pericolo' : 'testo';
  return (
    <Pressable
      testID={testID}
      onPress={spento ? undefined : onPress}
      onKeyDown={spento || !onPress ? undefined : spazioSuSito(onPress)}
      disabled={spento}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={spento}
      style={({ pressed, hovered }: StatoPressione) => ({
        flexGrow: 1,
        flexBasis: grande ? '100%' : stretta ? '40%' : 0,
        minWidth: tema.misura.tesseraIcona,
        minHeight: tema.misura.tesseraIcona,
        paddingVertical: tema.spazio.s,
        paddingHorizontal: tema.spazio.xxs,
        gap: tema.spazio.xxs,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        backgroundColor:
          pressed || (hovered && !spento) ? tema.colori.superficieAlta : tema.colori.superficie,
        opacity: spento ? tema.opacita.disattivato : 1,
      })}
    >
      {marchio ? (
        <Marchio nome="whatsapp" />
      ) : icona ? (
        <Icona nome={icona} misura="tessera" colore={colore} decorativa />
      ) : null}
      <Testo stile="secondario" colore={colore} numberOfLines={1}>
        {titolo}
      </Testo>
    </Pressable>
  );
}

// Avviso in linea: un errore o un'informazione dentro la schermata, mai un popup.
// Quando compare lo screen reader lo legge (gli errori interrompono, le informazioni aspettano).
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

import { IconaPrimaRiga } from '@/components/icona';
import { useDentroPannello } from '@/components/pannello/tono';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsAvviso = {
  tipo?: 'errore' | 'informazione';
  children: string;
  /** Per collegarlo al controllo che descrive (`aria-describedby` sul sito). */
  nativeID?: string;
};

export function AvvisoInLinea({ tipo = 'errore', children, nativeID }: PropsAvviso) {
  const errore = tipo === 'errore';
  // Il pannello è già `superficie`: sopra, il riquadro non si vedrebbe.
  const fondo = useDentroPannello() ? 'superficieAlta' : 'superficie';

  // iPhone non legge da solo una zona che cambia: si annuncia il testo quando compare o cambia.
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(children);
  }, [children]);

  return (
    <View
      nativeID={nativeID}
      accessible
      accessibilityRole={errore ? 'alert' : 'text'}
      accessibilityLiveRegion={errore ? 'assertive' : 'polite'}
      aria-live={errore ? 'assertive' : 'polite'}
      accessibilityLabel={children}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: tema.spazio.s,
        padding: tema.spazio.s,
        borderRadius: tema.raggio.controllo,
        backgroundColor: errore ? tema.colori.pericoloSfondo : tema.colori[fondo],
      }}
    >
      <IconaPrimaRiga
        accanto="secondario"
        nome={errore ? 'errore' : 'informazione'}
        colore={errore ? 'pericolo' : 'testoSecondario'}
        decorativa
      />
      <Testo stile="secondario" colore={errore ? 'testo' : 'testoSecondario'} style={{ flex: 1 }}>
        {children}
      </Testo>
    </View>
  );
}

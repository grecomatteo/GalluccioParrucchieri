// Il "+" del gestionale: un cerchio oro. Nell'agenda (schermate 24 e 25) galleggia in basso a destra,
// sopra il menu, e apre il nuovo appuntamento. Negli Avvisi (33) sta accanto al titolo: lì le righe
// hanno una levetta a destra e un cerchio che galleggia la coprirebbe (0.5.0-P2). Senza rete è
// spento, come ogni comando che scrive.
import { Pressable, type PressableStateCallbackType } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Icona } from '@/components/icona';
import { tema } from '@/theme';

type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

/** Diametro del cerchio: come l'altezza del pulsante principale. */
export const diametroPulsanteNuovo = tema.misura.pulsantePrincipale;

export type PropsPulsanteNuovo = {
  onPress: () => void;
  disattivato?: boolean;
  /** Dove galleggia: distanza dal fondo (sopra il menu) e dal bordo destro. Senza, sta dove lo si mette. */
  galleggia?: { inBasso: number; aDestra: number };
  etichetta?: string;
  testID?: string;
};

export function PulsanteNuovo({
  onPress,
  disattivato = false,
  galleggia,
  etichetta = 'Nuovo appuntamento',
  testID = 'nuovo-appuntamento',
}: PropsPulsanteNuovo) {
  return (
    <Pressable
      testID={testID}
      onPress={disattivato ? undefined : onPress}
      onKeyDown={disattivato ? undefined : spazioSuSito(onPress)}
      disabled={disattivato}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      aria-disabled={disattivato}
      style={(stato: StatoPressione) => [
        {
          width: diametroPulsanteNuovo,
          height: diametroPulsanteNuovo,
          borderRadius: tema.raggio.pillola,
          backgroundColor: stato.hovered ? tema.colori.oroAcceso : tema.colori.oro,
          alignItems: 'center',
          justifyContent: 'center',
        },
        galleggia && {
          position: 'absolute',
          bottom: galleggia.inBasso,
          right: galleggia.aDestra,
          boxShadow: tema.ombra.sospeso,
        },
        stato.pressed && { opacity: tema.opacita.premutoPieno },
        disattivato && { opacity: tema.opacita.disattivato },
      ]}
    >
      <Icona nome="piu" peso="bold" colore="suOro" decorativa />
    </Pressable>
  );
}

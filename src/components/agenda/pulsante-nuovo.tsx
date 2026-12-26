// Il "+" dell'agenda (schermate 24 e 25): cerchio oro in basso a destra, sopra il menu, che apre
// il nuovo appuntamento; lo stesso negli Avvisi (33) per scriverne uno. Senza rete è spento, come ogni comando che scrive.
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
  /** Distanza dal fondo (il menu che galleggia) e dal bordo destro. */
  inBasso: number;
  aDestra: number;
  etichetta?: string;
  testID?: string;
};

export function PulsanteNuovo({
  onPress,
  disattivato = false,
  inBasso,
  aDestra,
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
          position: 'absolute',
          bottom: inBasso,
          right: aDestra,
          width: diametroPulsanteNuovo,
          height: diametroPulsanteNuovo,
          borderRadius: tema.raggio.pillola,
          backgroundColor: stato.hovered ? tema.colori.oroAcceso : tema.colori.oro,
          alignItems: 'center',
          justifyContent: 'center',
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

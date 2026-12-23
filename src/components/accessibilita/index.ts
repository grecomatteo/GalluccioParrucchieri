// Attributi ARIA che il sito capisce e React Native no. react-native-web li scrive nell'HTML,
// ma i tipi di React Native non li dichiarano: si passano con `{...ariaSito({...})}`.
// Gli stati (checked, selected, busy, disabled, expanded) invece si danno sempre come `aria-*`
// e mai con `accessibilityState`: valgono su iPhone, Android e sito, mentre il sito ignora
// `accessibilityState` (lo vieta il lint, scripts/eslint-design.js).
import { Platform } from 'react-native';

export type AriaSito = {
  /** La voce del menu che corrisponde alla pagina aperta. */
  'aria-current'?: 'page';
  /** `id` (nativeID) del testo che descrive il campo: errore o aiuto. */
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
  /** Nome di un pannello: sul telefono `Modal` non lo prende. */
  'aria-label'?: string;
  /** Livello dell'intestazione: 1 per il titolo della schermata, 2 per le sezioni. */
  'aria-level'?: number;
};

/** Sul sito restituisce gli attributi, su iPhone e Android niente. */
export function ariaSito(attributi: AriaSito): object {
  return Platform.OS === 'web' ? attributi : {};
}

type TastoSito = { key?: string; repeat?: boolean; preventDefault?: () => void };

/**
 * Sul sito react-native-web attiva con la barra spaziatrice solo i pulsanti: i controlli con un
 * altro ruolo (`radio`, `checkbox`) la gestiscono qui. Senza `preventDefault` lo spazio farebbe
 * anche scorrere la pagina; tenendolo premuto la scelta scatta una volta sola. Sul telefono niente.
 */
export function spazioSuSito(onScegli: () => void, disattivato = false) {
  if (Platform.OS !== 'web') return undefined;
  return (evento: TastoSito) => {
    if (evento.key !== ' ' || disattivato) return;
    evento.preventDefault?.();
    if (evento.repeat) return;
    onScegli();
  };
}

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
  /** Livello dell'intestazione: 1 per il titolo della schermata, 2 per le sezioni. */
  'aria-level'?: number;
};

/** Sul sito restituisce gli attributi, su iPhone e Android niente. */
export function ariaSito(attributi: AriaSito): object {
  return Platform.OS === 'web' ? attributi : {};
}

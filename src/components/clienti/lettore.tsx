// Sul sito il codice si scrive a mano: nel browser expo-camera scarica il lettore da un servizio
// esterno, che il sito non usa (T4-07). La versione dell'app è in lettore.native.tsx.
export type PropsLettore = {
  /** Il contenuto di un QR qualsiasi; può arrivare più volte per lo stesso. */
  onLetto: (contenuto: string) => void;
};

export const conFotocamera = false;

export function Lettore(_: PropsLettore) {
  return null;
}

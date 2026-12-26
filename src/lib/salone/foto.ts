// Foto pubbliche del salone (barbieri, lavori, prodotti) dal bucket `salone-pubblico`, in misura
// ridotta: il servizio di trasformazione (`/storage/v1/render/image/`) le ritaglia, le comprime e
// toglie i metadati EXIF (posizione dello scatto, modello del telefono). expo-image le tiene poi in
// cache.

// La stessa regola del database (migrazione 0081): un percorso diverso non diventa mai un indirizzo.
const PERCORSO = /^(barbieri|lavori|prodotti)\/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|png|webp)$/;

/**
 * Le sole larghezze che si chiedono al server. Ogni misura nuova è un'immagine nuova da preparare
 * per il servizio, che ha mezza CPU: chiedere i pixel esatti di ogni telefono vanificherebbe la
 * cache (specifica della tappa 5, "Prestazioni").
 */
export const larghezzeFoto = [240, 360, 480, 720, 1080] as const;

/** Oltre, il servizio di trasformazione rifiuta la richiesta. */
const altezzaMassima = 2500;

/** La prima larghezza che copre `pixel`; la più grande se nessuna basta. */
export function larghezzaFoto(pixel: number): number {
  return larghezzeFoto.find((l) => l >= pixel) ?? 1080;
}

/**
 * Indirizzo della foto larga almeno `pixel` veri (punti × densità dello schermo).
 * `proporzione` (larghezza / altezza) è quella del riquadro che la mostra: 1, un quadrato, di
 * partenza; se non è quella della foto, quello che avanza si taglia al centro.
 * null se manca il percorso, se non è valido o se l'app non ha l'indirizzo del backend.
 */
export function urlFoto(
  percorso: string | null | undefined,
  pixel: number,
  {
    proporzione = 1,
    base = process.env.EXPO_PUBLIC_SUPABASE_URL,
  }: { proporzione?: number; base?: string | undefined } = {},
): string | null {
  if (!percorso || !PERCORSO.test(percorso) || !base) return null;
  const larghezza = larghezzaFoto(pixel);
  const altezza = Math.min(altezzaMassima, Math.max(1, Math.round(larghezza / proporzione)));
  const radice = base.replace(/\/+$/, '');
  return `${radice}/storage/v1/render/image/public/salone-pubblico/${percorso}?width=${larghezza}&height=${altezza}&resize=cover&quality=75`;
}

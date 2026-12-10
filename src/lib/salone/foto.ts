// Foto dei barbieri dal bucket pubblico `salone-pubblico`, in misura ridotta: il servizio di
// trasformazione (`/storage/v1/render/image/`) le ritaglia, le comprime e toglie i metadati EXIF
// (posizione dello scatto, modello del telefono). expo-image le tiene poi in cache.

// La stessa regola del database (migrazione 0013): un percorso diverso non diventa mai un indirizzo.
const PERCORSO = /^barbieri\/[A-Za-z0-9_-]{1,100}\.(jpg|jpeg|png|webp)$/;

/** Lato massimo chiesto al server: oltre, la foto pesa senza che si veda la differenza. */
export const latoMassimoFoto = 800;

/**
 * Indirizzo della foto ritagliata a quadrato di `lato` pixel veri (punti × densità dello schermo).
 * null se manca il percorso, se non è valido o se l'app non ha l'indirizzo del backend.
 */
export function urlFoto(
  percorso: string | null | undefined,
  lato: number,
  base: string | undefined = process.env.EXPO_PUBLIC_SUPABASE_URL,
): string | null {
  if (!percorso || !PERCORSO.test(percorso) || !base) return null;
  const pixel = Math.min(latoMassimoFoto, Math.max(1, Math.round(lato)));
  const radice = base.replace(/\/+$/, '');
  return `${radice}/storage/v1/render/image/public/salone-pubblico/${percorso}?width=${pixel}&height=${pixel}&resize=cover&quality=75`;
}

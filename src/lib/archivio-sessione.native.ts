// iOS e Android: la sessione si salva in un database SQLite locale, tramite il localStorage
// che expo-sqlite installa (consigliato da Expo per Supabase). Resta salvata tra un'apertura e l'altra.
import 'expo-sqlite/localStorage/install';

export function archivioSessione(): Storage {
  return globalThis.localStorage;
}

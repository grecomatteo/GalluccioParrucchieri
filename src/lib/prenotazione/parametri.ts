// Parametri delle rotte della prenotazione: arrivano da un indirizzo, quindi da chiunque. Si
// accetta solo un identificativo (uuid) o la parola `chiunque`; tutto il resto vale "assente" e la
// schermata riparte dal passo giusto. Che l'id esista davvero lo controlla la schermata con i dati.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parametroId(valore: string | string[] | undefined): string | null {
  const testo = Array.isArray(valore) ? valore[0] : valore;
  if (typeof testo !== 'string') return null;
  if (testo === 'chiunque') return testo;
  return uuid.test(testo) ? testo.toLowerCase() : null;
}

// I conti dell'elenco riordinabile: spostare una voce e capire dove cade quella trascinata.
// Funzioni pure, senza React: quelle segnate 'worklet' girano anche sul thread dell'interfaccia,
// fotogramma per fotogramma mentre si trascina.

/** Le voci con quella in posizione `da` portata in posizione `a`; le altre scorrono. */
export function sposta<T>(voci: readonly T[], da: number, a: number): T[] {
  const copia = [...voci];
  if (da < 0 || da >= copia.length || a < 0 || a >= copia.length || da === a) return copia;
  const [voce] = copia.splice(da, 1);
  copia.splice(a, 0, voce as T);
  return copia;
}

/**
 * La posizione in cui cade la voce `da` trascinata di `spostamento` punti, con le altezze delle
 * righe e lo spazio tra una riga e l'altra. Conta il centro della voce trascinata: passa sotto la
 * riga vicina quando ne supera la metà.
 */
export function destinazione(
  altezze: readonly number[],
  spazio: number,
  da: number,
  spostamento: number,
): number {
  'worklet';
  const n = altezze.length;
  if (n === 0 || da < 0 || da >= n) return da;
  let cima = 0;
  for (let i = 0; i < da; i++) cima += (altezze[i] ?? 0) + spazio;
  const centro = cima + (altezze[da] ?? 0) / 2 + spostamento;
  let inizio = 0;
  for (let i = 0; i < n; i++) {
    const fine = inizio + (altezze[i] ?? 0);
    if (centro < fine + spazio / 2) return i;
    inizio = fine + spazio;
  }
  return n - 1;
}

/**
 * Di quanto scorre la riga `i` mentre la voce `da` è sopra la posizione `a`: le righe tra le due
 * fanno posto alla voce trascinata, salendo o scendendo della sua altezza.
 */
export function scostamento(
  altezze: readonly number[],
  spazio: number,
  da: number,
  a: number,
  i: number,
): number {
  'worklet';
  if (da < 0 || i === da) return 0;
  const posto = (altezze[da] ?? 0) + spazio;
  if (da < a && i > da && i <= a) return -posto;
  if (a < da && i >= a && i < da) return posto;
  return 0;
}

/**
 * Di quanto si sposta la voce `da` per arrivare in posizione `a`: le altezze delle righe che
 * scavalca, più lo spazio tra una e l'altra (in giù positivo, in su negativo).
 */
export function distanza(
  altezze: readonly number[],
  spazio: number,
  da: number,
  a: number,
): number {
  'worklet';
  if (da < 0 || a < 0 || da === a) return 0;
  let somma = 0;
  if (a > da) {
    for (let i = da + 1; i <= a; i++) somma += (altezze[i] ?? 0) + spazio;
    return somma;
  }
  for (let i = a; i < da; i++) somma += (altezze[i] ?? 0) + spazio;
  return -somma;
}

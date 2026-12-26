// Il prezzo scritto a mano nel gestionale: euro con al più due cifre di centesimi, con la virgola o
// con il punto ("22", "22,5", "22.50", "22 €"). Si lavora sempre in centesimi interi, mai con i
// numeri con la virgola di JavaScript (0,1 + 0,2 non fa 0,3), come `prezzo_centesimi` nel database.

/** Il prezzo più alto che il campo accetta: un errore di battitura, non un listino vero. */
export const prezzoMassimoCentesimi = 1_000_00;

export type PrezzoLetto = { ok: true; centesimi: number } | { ok: false; errore: string };

/** `minimo` sopra lo zero: qui niente è gratis (un prodotto). */
export function leggiPrezzo(
  testo: string,
  minimo = 0,
  massimo = prezzoMassimoCentesimi,
): PrezzoLetto {
  const spogliato = testo.replace(/[\s€]/g, '');
  if (spogliato === '') {
    return {
      ok: false,
      errore: minimo > 0 ? 'Scrivi il prezzo.' : 'Scrivi il prezzo, anche 0 se è gratis.',
    };
  }
  // Il punto delle migliaia all'italiana ("1.000", "1.250,50"): si toglie prima di leggere.
  const pulito = /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(spogliato)
    ? spogliato.replace(/\./g, '')
    : spogliato;
  const parti = /^(\d{1,7})(?:[.,](\d{0,2}))?$/.exec(pulito);
  if (!parti) {
    return /^\d+[.,]\d{3,}$/.test(pulito)
      ? { ok: false, errore: 'Al massimo due cifre dopo la virgola, come 22,50.' }
      : { ok: false, errore: 'Scrivi solo il numero, come 22 o 22,50.' };
  }
  const euro = Number(parti[1]);
  const centesimi = Number((parti[2] ?? '').padEnd(2, '0'));
  const totale = euro * 100 + centesimi;
  if (totale < minimo) return { ok: false, errore: 'Il prezzo deve essere sopra lo zero.' };
  if (totale > massimo) {
    return { ok: false, errore: 'Il prezzo è troppo alto: controlla le cifre.' };
  }
  return { ok: true, centesimi: totale };
}

/** Il prezzo come si riscrive nel campo: "22", "22,50". Senza simbolo, che sta fuori dal testo. */
export function testoPrezzo(centesimi: number): string {
  const euro = Math.trunc(centesimi / 100);
  const resto = centesimi % 100;
  return resto === 0 ? String(euro) : `${euro},${String(resto).padStart(2, '0')}`;
}

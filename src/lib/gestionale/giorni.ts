// I giorni dell'agenda come testo "AAAA-MM-GG" (il parametro `giorno` della rotta): oggi nel fuso
// del salone, la settimana della striscia dei giorni, i nomi da scrivere. Conti di calendario puri,
// senza fuso: un giorno del calendario è lo stesso ovunque.
import { leggiData, testoData } from '@/components/mini-calendario/mese';
import { aggiungiGiorni } from '@/lib/prenotazione/orari';
import { adessoServer } from '@/lib/orologio';
import { nomeGiorno, nomeMese, partiNelFuso, siglaMese, type Giorno } from '@/lib/salone/fuso';

/** Il giorno di un istante nel fuso del salone; `null` se il fuso non si legge. */
export function giornoNelSalone(istante: Date, fuso: string): string | null {
  try {
    return testoData(partiNelFuso(istante, fuso));
  } catch {
    return null;
  }
}

/** Oggi nel fuso del salone; `null` se il fuso non si legge. */
export function oggiNelSalone(fuso: string): string | null {
  return giornoNelSalone(adessoServer(), fuso);
}

/** Il giorno dell'indirizzo se è una data vera, altrimenti `null` (la schermata usa oggi). */
export function giornoDallaRotta(valore: unknown): string | null {
  const data = leggiData(valore);
  return data ? testoData(data) : null;
}

/** 1 = lunedì … 7 = domenica. */
export function giornoSettimana(giorno: string): Giorno {
  const [a, m, g] = giorno.split('-').map(Number);
  const zero = new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, g ?? 1)).getUTCDay();
  return (zero === 0 ? 7 : zero) as Giorno;
}

/** I sette giorni da lunedì a domenica della settimana di `giorno`. */
export function settimanaDi(giorno: string): string[] {
  const lunedi = aggiungiGiorni(giorno, 1 - giornoSettimana(giorno));
  return Array.from({ length: 7 }, (_, i) => aggiungiGiorni(lunedi, i));
}

/** "Giovedì 10 dicembre". */
export function titoloGiorno(giorno: string): string {
  const [, m, g] = giorno.split('-').map(Number);
  return `${nomeGiorno(giornoSettimana(giorno))} ${g ?? ''} ${nomeMese(m ?? 0)}`;
}

/** "Giovedì 10 dic" o "28 dic – 3 gen": il titolo dell'agenda sul telefono, su una riga. */
export function conMeseBreve(giorni: readonly string[]): string {
  const primo = giorni[0] ?? '';
  const ultimo = giorni.at(-1) ?? primo;
  const mese = (g: string) => siglaMese(Number(g.slice(5, 7)));
  if (giorni.length < 2) {
    return `${nomeGiorno(giornoSettimana(primo))} ${numeroGiorno(primo)} ${mese(primo)}`;
  }
  const inizio = mese(primo) === mese(ultimo) ? '' : ` ${mese(primo)}`;
  return `${numeroGiorno(primo)}${inizio} – ${numeroGiorno(ultimo)} ${mese(ultimo)}`;
}

/** Il numero del giorno del mese: 10. */
export function numeroGiorno(giorno: string): number {
  return Number(giorno.slice(8, 10));
}

/** "7 – 13 dicembre", o "28 dicembre – 3 gennaio" se la settimana passa da un mese all'altro. */
export function titoloSettimana(giorni: readonly string[]): string {
  const primo = giorni[0] ?? '';
  const ultimo = giorni[giorni.length - 1] ?? primo;
  const mese = (g: string) => nomeMese(Number(g.slice(5, 7)));
  return mese(primo) === mese(ultimo)
    ? `${numeroGiorno(primo)} – ${numeroGiorno(ultimo)} ${mese(ultimo)}`
    : `${numeroGiorno(primo)} ${mese(primo)} – ${numeroGiorno(ultimo)} ${mese(ultimo)}`;
}

// Logo e forbici della carta sul sito: tracciati SVG fermi, nitidi a ogni zoom e senza immagini da
// scaricare (vedi disegni.tsx per il telefono).
import { icone } from '@/components/icona';
import { Logo } from '@/components/logo';
import { tema } from '@/theme';

export function LogoCarta({ larghezza }: { larghezza: number; altezza: number }) {
  return <Logo posto="cartaFedelta" variante="nero" decorativo style={{ width: larghezza }} />;
}

const DisegnoForbici = icone.forbici;

export function Forbici({ misura }: { misura: number }) {
  return <DisegnoForbici size={misura} weight="bold" color={tema.colori.oro} />;
}

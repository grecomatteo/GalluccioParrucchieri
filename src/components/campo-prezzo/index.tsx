// Campo del prezzo in euro con i centesimi: si scrive con la virgola o con il punto ("22,50",
// "22.5"). Chi lo usa riceve sempre centesimi interi, o null finché il testo non è un prezzo.
// L'errore compare quando si esce dal campo, non a ogni lettera; uscendo il testo si riscrive
// nella forma giusta ("22.5" diventa "22,50").
import { useState } from 'react';

import { Campo, type PropsCampo } from '@/components/campo';

import { leggiPrezzo, testoPrezzo } from './prezzo';

export * from './prezzo';

export type PropsCampoPrezzo = Omit<
  PropsCampo,
  'value' | 'onChangeText' | 'keyboardType' | 'icona' | 'password'
> & {
  /** Il prezzo di partenza in centesimi; null per un campo vuoto. */
  centesimi: number | null;
  /** Centesimi interi, o null se il testo scritto non è un prezzo. */
  onCambia: (centesimi: number | null) => void;
};

export function CampoPrezzo({ centesimi, onCambia, errore, onBlur, ...props }: PropsCampoPrezzo) {
  const [testo, setTesto] = useState(centesimi === null ? '' : testoPrezzo(centesimi));
  const [toccato, setToccato] = useState(false);
  const letto = leggiPrezzo(testo);
  return (
    <Campo
      {...props}
      icona="prezzo"
      value={testo}
      keyboardType="decimal-pad"
      inputMode="decimal"
      onChangeText={(nuovo) => {
        setTesto(nuovo);
        const risultato = leggiPrezzo(nuovo);
        onCambia(risultato.ok ? risultato.centesimi : null);
      }}
      onBlur={(evento) => {
        setToccato(true);
        if (letto.ok) setTesto(testoPrezzo(letto.centesimi));
        onBlur?.(evento);
      }}
      errore={errore ?? (toccato && !letto.ok ? letto.errore : null)}
    />
  );
}

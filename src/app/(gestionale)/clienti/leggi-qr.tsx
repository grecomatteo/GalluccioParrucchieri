// "Leggi il QR" (schermata 32): dall'elenco dei clienti e dalla scheda con un premio pronto.
import { useIsFocused } from 'expo-router';

import { LeggiQr } from '@/components/clienti/leggi-qr';
import { TitoloPagina } from '@/components/titolo-pagina';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function LeggiQrDelCliente() {
  // Serve solo a scrivere l'ora di un premio già usato: finché non c'è vale quello di Roma.
  const fuso = useSalone().data?.fuso ?? 'Europe/Rome';
  return (
    <>
      <TitoloPagina titolo="Leggi il QR" />
      <LeggiQr attiva={useIsFocused()} fuso={fuso} onIndietro={() => tornaIndietro('/clienti')} />
    </>
  );
}

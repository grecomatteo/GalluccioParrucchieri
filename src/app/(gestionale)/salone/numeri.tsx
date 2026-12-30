// Numeri del salone (schermata 47, tappa 5): solo il proprietario. Il contenuto sta in
// src/components/numeri/, i periodi e i testi in src/lib/gestionale/numeri.ts.
import { useIsFocused } from 'expo-router';

import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { Numeri, NumeriSkeleton } from '@/components/numeri/numeri-salone';
import { TitoloPagina } from '@/components/titolo-pagina';
import { useOggiNelSalone } from '@/lib/gestionale/adesso';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { useSalone } from '@/lib/salone';
import { metadatiPrivati } from '@/lib/salone/sito';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NumeriDelSalone() {
  const attiva = useIsFocused();
  const salone = useSalone();
  const fuso = salone.data?.fuso;
  const oggi = useOggiNelSalone(fuso, attiva);
  return (
    <>
      <TitoloPagina titolo="Numeri del salone" />
      <SoloProprietario>
        <ColonnaGestionale testID="numeri">
          <Intestazione titolo="Numeri." />
          {oggi && fuso ? (
            <Numeri oggi={oggi} fuso={fuso} attiva={attiva} />
          ) : salone.isError ? (
            <ErroreSezione onRiprova={() => void salone.refetch()} testID="numeri-errore" />
          ) : (
            <NumeriSkeleton />
          )}
        </ColonnaGestionale>
      </SoloProprietario>
    </>
  );
}

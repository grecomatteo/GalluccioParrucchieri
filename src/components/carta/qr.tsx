// Il QR dello sconto. "Q" regge un quarto del disegno illeggibile: un riflesso, un dito, un vetro
// rotto.
import { Qr } from '@/components/qr';
import { testoQr } from '@/lib/carta';

export function QrSconto({ codice, lato }: { codice: string; lato: number }) {
  return (
    <Qr
      testo={testoQr(codice)}
      lato={lato}
      etichetta="QR dello sconto, da mostrare in salone"
      testID="qr-sconto"
    />
  );
}

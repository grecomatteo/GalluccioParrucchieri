// "Chiama il salone" e "Scrivi al salone su WhatsApp": quando dall'app non si può più fare (oltre il
// limite, troppe modifiche) si passa dal salone. Solo i contatti che ci sono; nessuno, niente.
import { Linking } from 'react-native';

import { Pulsante } from '@/components/pulsante';
import type { Collegamenti } from '@/lib/salone';

/** true se c'è almeno un contatto da mostrare. */
export function ciSonoContatti(collegamenti: Collegamenti | null | undefined): boolean {
  return !!(collegamenti?.telefono || collegamenti?.whatsapp);
}

export function PulsantiContatti({ collegamenti }: { collegamenti: Collegamenti | null }) {
  return (
    <>
      {collegamenti?.telefono ? (
        <Pulsante
          titolo="Chiama il salone"
          icona="telefono"
          onPress={() => apri(collegamenti.telefono as string)}
          testID="chiama-salone"
        />
      ) : null}
      {collegamenti?.whatsapp ? (
        <Pulsante
          titolo="Scrivi al salone su WhatsApp"
          // Senza telefono è lui il pulsante principale.
          variante={collegamenti.telefono ? 'secondario' : 'principale'}
          onPress={() => apri(collegamenti.whatsapp as string)}
          testID="whatsapp-salone"
        />
      ) : null}
    </>
  );
}

// Se il sistema non sa aprirlo (tel: su un computer) non succede nulla: niente errori per un tocco.
function apri(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

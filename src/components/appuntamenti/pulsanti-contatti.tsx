// "Chiama il salone" e "Scrivi al salone su WhatsApp": quando dall'app non si può più fare (oltre il
// limite, troppe modifiche) si passa dal salone. Solo i contatti che ci sono; nessuno, niente.
// Sul sito sotto "Chiama il salone" c'è anche il numero scritto: da un computer `tel:` spesso non
// apre niente, e il cliente deve poterlo comporre a mano.
import { Linking, Platform } from 'react-native';

import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { telefonoLeggibile, type Collegamenti } from '@/lib/salone';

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
      {collegamenti?.telefono && Platform.OS === 'web' ? (
        <Testo stile="secondario" selectable style={{ textAlign: 'center' }} testID="numero-salone">
          {`Il numero del salone: ${telefonoLeggibile(collegamenti.telefono.replace(/^tel:/, ''))}`}
        </Testo>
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

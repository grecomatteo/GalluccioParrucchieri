// Prima della domanda del sistema: a cosa serve la fotocamera. Se è stata negata per sempre, la
// strada per le impostazioni; il codice si può comunque scrivere a mano, sotto.
import { Linking } from 'react-native';

import { Card } from '@/components/card';
import { Icona } from '@/components/icona';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsRichiestaFotocamera = {
  /** Il sistema non chiede più: si cambia solo dalle impostazioni del telefono. */
  negata: boolean;
  onChiedi: () => void;
};

export function RichiestaFotocamera({ negata, onChiedi }: PropsRichiestaFotocamera) {
  return (
    <Card testID="richiesta-fotocamera" spazio="ampio" style={{ gap: tema.spazio.m }}>
      <Icona nome="fotocamera" colore="oro" decorativa />
      <Testo>
        {negata
          ? 'La fotocamera è spenta per questa app. Per leggere il QR accendila dalle impostazioni del telefono, oppure scrivi il codice qui sotto.'
          : 'La fotocamera serve per leggere il QR sul retro della carta del cliente. Non scatta e non salva niente.'}
      </Testo>
      <Pulsante
        titolo={negata ? 'Apri le impostazioni' : 'Usa la fotocamera'}
        variante="secondario"
        onPress={negata ? () => void Linking.openSettings().catch(() => undefined) : onChiedi}
        testID={negata ? 'apri-impostazioni' : 'usa-fotocamera'}
      />
    </Card>
  );
}

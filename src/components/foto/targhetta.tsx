// La targhetta su una foto dei lavori o della vetrina: il barbiere, il prezzo, "Nascosto".
import { View } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { scalaMassimaControlli } from '@/theme/scala-sito';

/** Una scritta sopra una foto: ha un fondo pieno suo, così si legge su qualunque foto. */
export function Targhetta({
  testo,
  icona,
  righe = 1,
}: {
  testo: string;
  icona?: NomeIcona;
  /** Due dove una tessera stretta taglierebbe il cognome: due barbieri si chiamano Vincenzo. */
  righe?: number;
}) {
  return (
    <View
      style={{
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.xxs,
        paddingHorizontal: tema.spazio.xs,
        borderRadius: tema.raggio.blocco,
        backgroundColor: tema.colori.sfondo,
      }}
    >
      {icona ? <Icona nome={icona} misura="blocco" colore="testoSecondario" decorativa /> : null}
      <Testo
        stile="bloccoDettaglio"
        numberOfLines={righe}
        maxFontSizeMultiplier={scalaMassimaControlli}
        style={{ flexShrink: 1 }}
      >
        {testo}
      </Testo>
    </View>
  );
}

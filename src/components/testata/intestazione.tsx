// La testata delle pagine aperte da una pila (profilo, Salone, note legali): la stessa delle altre
// schermate, con la freccia alla stessa altezza e in linea con il titolo. Resta ferma mentre la
// pagina scorre. Si usa come `header` nelle opzioni del navigatore, che lascia il gesto indietro.
import { useCanGoBack, type Href } from 'expo-router';
import { View } from 'react-native';

import { Testata } from '@/components/testata';
import { useMargineInAlto } from '@/components/zona-sicura';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { tema } from '@/theme';

type Props = {
  /** Da dove si arriva ("Salone", "Profilo"): il nome della pagina è già nel titolo grande. */
  etichetta: string;
  /** Dove porta la freccia se la pagina è aperta da un indirizzo, senza niente dietro. */
  altrimenti: Href;
  /** Al posto del ritorno normale, se la freccia deve andare altrove. */
  onIndietro?: () => void;
  /** Come si chiama quel posto per lo screen reader, se non è la schermata di prima. */
  nomeAltrimenti?: string;
  /** Dentro il gestionale da 900 punti non c'è la barra in alto: il margine di sistema serve. */
  gestionale?: boolean;
  /** Quanto è larga la colonna della pagina, margini esclusi. */
  larghezza?: number;
};

export function IntestazionePagina({
  etichetta,
  altrimenti,
  nomeAltrimenti,
  onIndietro = () => tornaIndietro(altrimenti),
  gestionale = false,
  larghezza = tema.larghezza.lettura,
}: Props) {
  const puoTornare = useCanGoBack();
  const margine = useMargineInAlto();
  const barraInAlto = useMenuInAlto() && !gestionale;
  return (
    <View
      testID="intestazione-pagina"
      style={{
        alignItems: 'center',
        backgroundColor: tema.colori.sfondo,
        // Gli stessi spazi di `SchermataTestata`.
        paddingTop: barraInAlto ? tema.spazio.xl : margine + tema.spazio.xs,
        paddingHorizontal: tema.spazio.margineSchermata,
      }}
    >
      <View style={{ width: '100%', maxWidth: larghezza }}>
        <Testata
          etichetta={etichetta}
          nomeIndietro={puoTornare ? undefined : nomeAltrimenti}
          onIndietro={onIndietro}
        />
      </View>
    </View>
  );
}

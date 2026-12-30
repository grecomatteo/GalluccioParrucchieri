// La campanella della Home (schermata 6) e della barra in alto: porta agli avvisi del salone. Il
// punto oro dice che c'è qualcosa da leggere; quanti, lo dice il nome per lo screen reader.
import { router } from 'expo-router';
import { View } from 'react-native';

import { PulsanteIcona } from '@/components/pulsante-icona';
import { nomeCampanella, useMieiAvvisi } from '@/lib/miei-avvisi';
import { tema } from '@/theme';

/** Solo per chi ha fatto l'accesso: chi la usa non la mostra al visitatore. */
export function Campanella() {
  // Se la lettura non riesce la campanella resta, senza punto: l'elenco dice cosa non va.
  const daLeggere = useMieiAvvisi().data?.daLeggere ?? 0;
  return (
    <PulsanteIcona
      testID="campanella"
      icona="campanella"
      etichetta={nomeCampanella(daLeggere)}
      onPress={() => router.navigate('/i-tuoi-avvisi')}
      aspetto="pieno"
    >
      {daLeggere > 0 ? (
        <View
          testID="campanella-punto"
          style={{
            position: 'absolute',
            top: tema.spazio.xs,
            right: tema.spazio.xs,
            width: tema.spazio.s,
            height: tema.spazio.s,
            borderRadius: tema.spazio.s / 2,
            borderWidth: 2,
            borderColor: tema.colori.superficie,
            backgroundColor: tema.colori.oro,
          }}
        />
      ) : null}
    </PulsanteIcona>
  );
}

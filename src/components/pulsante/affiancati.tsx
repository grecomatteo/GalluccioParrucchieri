// Due pulsanti secondari uno accanto all'altro ("Calendario" e "Indicazioni"), larghi uguali e
// insieme quanto la colonna. Dove una scritta non starebbe intera, uno sotto l'altro.
import { Children, cloneElement, isValidElement, type ReactNode } from 'react';
import { View } from 'react-native';

import type { PropsPulsante } from '@/components/pulsante';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

/** Il posto per icona e "Indicazioni": sotto, i pulsanti vanno a capo invece di tagliarla. */
const larghezzaMinima = 148;

/** Accetta solo `Pulsante`; quelli che non ci sono (`null`) lasciano il posto agli altri. */
export function PulsantiAffiancati({ children }: { children: ReactNode }) {
  const inColonna = useInColonna();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
      {Children.map(children, (figlio) =>
        isValidElement<PropsPulsante>(figlio)
          ? cloneElement(figlio, {
              style: [
                {
                  flexGrow: 1,
                  flexBasis: inColonna ? '100%' : 0,
                  minWidth: larghezzaMinima,
                  paddingHorizontal: tema.spazio.m,
                },
                figlio.props.style,
              ],
            })
          : null,
      )}
    </View>
  );
}

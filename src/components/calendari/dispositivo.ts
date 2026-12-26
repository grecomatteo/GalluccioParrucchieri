// Da dove si collega: Google aggiunge un calendario solo dal computer, quindi il sito aperto dal
// telefono (finestra compatta) non vale come computer.
import { Platform } from 'react-native';

import type { Dispositivo } from '@/lib/gestionale';
import { useLarghezza } from '@/theme';

export function useDispositivo(): Dispositivo {
  const compatta = useLarghezza() === 'compatta';
  if (Platform.OS === 'web') return compatta ? 'web-telefono' : 'web';
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

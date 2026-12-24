import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';

/**
 * Toglie `id` dall'indirizzo di un elenco. Aprendo un dettaglio da un indirizzo (`/agenda/<id>`)
 * Expo Router mette sotto l'elenco con gli stessi parametri: chiuso il dettaglio restava
 * `/agenda?id=…` (report di prova 0.3.0, P5). Con `navigation.setParams`, che cambia questa
 * schermata e non quella in vista.
 */
export function useSenzaIdDiTroppo(): void {
  const navigation = useNavigation();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const diTroppo = id !== undefined;
  useEffect(() => {
    if (diTroppo) navigation.setParams({ id: undefined } as never);
  }, [diTroppo, navigation]);
}

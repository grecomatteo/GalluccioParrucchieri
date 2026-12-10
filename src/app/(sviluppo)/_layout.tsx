// Pagine per chi sviluppa (catalogo dei componenti). Esistono solo in sviluppo: nelle build di
// produzione e nel sito esportato __DEV__ è falso e chi apre l'indirizzo torna alla Home.
import { Redirect, Stack } from 'expo-router';

export default function LayoutSviluppo() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}

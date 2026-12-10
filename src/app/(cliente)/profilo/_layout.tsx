// Il profilo è una pila: dalla tappa 1 (PR 13) vi si aprono i dati personali.
import { Stack } from 'expo-router';

export default function LayoutProfilo() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

// Branch di prova: l'app apre direttamente la prova di fluidità dell'apertura.
import { Stack } from 'expo-router';

import { ProvaApertura } from '@/components/apertura/prova-apertura';

export default function Index() {
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ProvaApertura />
    </>
  );
}

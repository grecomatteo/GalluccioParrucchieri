import { Stack } from 'expo-router';

import { SessioneProvider } from '@/lib/sessione';

export default function RootLayout() {
  return (
    <SessioneProvider>
      <Stack />
    </SessioneProvider>
  );
}

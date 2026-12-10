import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useSessione } from '@/lib/sessione';

export default function Index() {
  const { sessione } = useSessione();

  return (
    <View style={styles.container}>
      <Text accessibilityRole="header">Galluccio Parrucchieri</Text>
      <Link href={sessione ? '/profilo' : '/accesso'}>{sessione ? 'Profilo' : 'Accedi'}</Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
});

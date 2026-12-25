// Vetro della barra del menu: il fondo su cui si intravede il contenuto che scorre sotto.
// - iPhone con iOS 26 o più recente: il Liquid Glass del sistema (expo-glass-effect), che segue da
//   solo "Riduci trasparenza" e il contrasto scelti nelle impostazioni.
// - iPhone precedenti e Android: fondo pieno. La sfocatura per Android da 12 e per gli iPhone
//   precedenti arriva con expo-blur (HB-02 in docs/decisioni-aperte.md).
// Sul sito c'è index.web.tsx.
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, StyleSheet, View } from 'react-native';

import { tema } from '@/theme';

/** Riempie il contenitore; sta dietro ai comandi, non prende tocchi e lo screen reader lo salta. */
export function Vetro() {
  return (
    <View
      testID="vetro"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      <Materiale />
    </View>
  );
}

function Materiale() {
  // Alcune beta di iOS 26 dicono di avere il vetro ma non l'API, e l'app si chiuderebbe.
  if (Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable()) {
    return (
      <GlassView
        testID="vetro-liquido"
        glassEffectStyle="regular"
        colorScheme="dark"
        tintColor={tema.colori.vetroLiquido}
        // Il raggio vero, non 999: qui la forma decide anche come il vetro piega la luce ai bordi.
        style={[StyleSheet.absoluteFill, { borderRadius: tema.misura.barraMenu / 2 }]}
      />
    );
  }
  return (
    <View
      testID="vetro-pieno"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: tema.raggio.pillola,
          borderWidth: 1,
          borderColor: tema.colori.bordoVetro,
          backgroundColor: tema.colori.superficie,
        },
      ]}
    />
  );
}

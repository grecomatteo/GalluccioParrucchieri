// Fondo della Home: il logo largo 150 e i collegamenti a informativa, termini e Instagram.
// Indirizzo e telefono stanno appena sopra, in "Dove siamo".
import { Link } from 'expo-router';
import { Platform, View } from 'react-native';

import { Logo } from '@/components/logo';
import { Testo } from '@/components/testo';
import { collegamentiContatti, type Contatti } from '@/lib/salone';
import { tema } from '@/theme';

import { apriCollegamento } from './apri';

const stileCollegamento = {
  minHeight: tema.misura.areaToccabileMinima,
  justifyContent: 'center' as const,
};

export function Piede({ contatti }: { contatti: Contatti | undefined }) {
  const instagram = contatti ? collegamentiContatti(contatti, Platform.OS).instagram : undefined;
  return (
    <View
      testID="piede"
      style={{
        alignItems: 'center',
        gap: tema.spazio.m,
        paddingTop: tema.spazio.xl,
        // eslint-disable-next-line no-restricted-syntax -- il filo sopra il piede della pagina
        borderTopWidth: 1,
        borderTopColor: tema.colori.bordo,
      }}
    >
      <Logo posto="fondoHome" />
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: tema.spazio.l,
        }}
      >
        <Link href="/informativa" style={stileCollegamento}>
          <Testo stile="secondario">Informativa privacy</Testo>
        </Link>
        <Link href="/termini" style={stileCollegamento}>
          <Testo stile="secondario">Termini</Testo>
        </Link>
        {instagram ? (
          <Testo
            stile="secondario"
            accessibilityRole="link"
            onPress={() => apriCollegamento(instagram)}
            style={stileCollegamento}
          >
            Instagram
          </Testo>
        ) : null}
      </View>
    </View>
  );
}

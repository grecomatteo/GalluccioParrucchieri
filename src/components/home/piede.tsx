// Fondo della Home: il logo largo 150 e i collegamenti a informativa, termini e Instagram.
// Su schermo largo anche il nome e i contatti del salone, come il piè di pagina del sito.
import { Link } from 'expo-router';
import { Platform, View } from 'react-native';

import { Logo } from '@/components/logo';
import { Testo } from '@/components/testo';
import {
  collegamentiContatti,
  indirizzoCompleto,
  telefonoLeggibile,
  type Contatti,
} from '@/lib/salone';
import { tema } from '@/theme';

import { apriCollegamento } from './apri';

const stileCollegamento = {
  minHeight: tema.misura.areaToccabileMinima,
  justifyContent: 'center' as const,
};

export function Piede({
  contatti,
  nomeSalone,
}: {
  contatti: Contatti | undefined;
  nomeSalone: string;
}) {
  const instagram = contatti ? collegamentiContatti(contatti, Platform.OS).instagram : undefined;
  const indirizzo = contatti ? indirizzoCompleto(contatti) : null;
  return (
    <View
      testID="piede"
      style={{
        alignItems: 'center',
        gap: tema.spazio.m,
        paddingTop: tema.spazio.xl,
        borderTopWidth: 1,
        borderTopColor: tema.colori.bordo,
      }}
    >
      <Logo posto="fondoHome" />
      {indirizzo || contatti?.telefono ? (
        <View style={{ alignItems: 'center', gap: tema.spazio.xxs }}>
          <Testo stile="riga">{nomeSalone}</Testo>
          {indirizzo ? <Testo colore="testoSecondario">{indirizzo}</Testo> : null}
          {contatti?.telefono ? (
            <Testo colore="testoSecondario" cifreFisse>
              {telefonoLeggibile(contatti.telefono)}
            </Testo>
          ) : null}
        </View>
      ) : null}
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

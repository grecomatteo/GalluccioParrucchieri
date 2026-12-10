// Interruttore con la sua scritta: acceso in oro. Tutta la riga si tocca.
// Su iPhone e Android la riga è l'interruttore per lo screen reader ("Promemoria, interruttore,
// attivo") e la levetta è nascosta. Sul sito il controllo è la levetta stessa (un <input> con il
// nome completo, che si commuta con la barra spaziatrice); la riga resta cliccabile col mouse ma
// non prende il focus, così Tab si ferma una volta sola.
import { Platform, Pressable, Switch, View, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type PropsInterruttore = {
  etichetta: string;
  descrizione?: string;
  acceso: boolean;
  onCambia: (acceso: boolean) => void;
  disattivato?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Interruttore({
  etichetta,
  descrizione,
  acceso,
  onCambia,
  disattivato = false,
  style,
  testID,
}: PropsInterruttore) {
  const nome = descrizione ? `${etichetta}, ${descrizione}` : etichetta;
  const sulSito = Platform.OS === 'web';

  return (
    <Pressable
      testID={testID}
      onPress={() => onCambia(!acceso)}
      disabled={disattivato}
      {...(sulSito
        ? { accessible: false, tabIndex: -1 as const }
        : {
            accessibilityRole: 'switch' as const,
            accessibilityLabel: nome,
            'aria-checked': acceso,
            'aria-disabled': disattivato,
          })}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
          paddingVertical: tema.spazio.xs,
        },
        disattivato && { opacity: opacitaDisattivato },
        style,
      ]}
    >
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga">{etichetta}</Testo>
        {descrizione ? <Testo stile="secondario">{descrizione}</Testo> : null}
      </View>
      <Switch
        testID="interruttore-levetta"
        value={acceso}
        onValueChange={onCambia}
        disabled={disattivato}
        // Spento, il binario è bordo-forte (3:1 sul fondo): con superficie-alta quasi non si vedeva.
        trackColor={{ false: tema.colori.bordoForte, true: tema.colori.oro }}
        thumbColor={tema.colori.testo}
        ios_backgroundColor={tema.colori.bordoForte}
        {...(sulSito
          ? { ...propsSoloSito, accessibilityLabel: nome }
          : {
              accessible: false,
              importantForAccessibility: 'no-hide-descendants' as const,
              accessibilityElementsHidden: true,
            })}
      />
    </Pressable>
  );
}

const opacitaDisattivato = 0.4;

/** Sul sito il pallino acceso ha un suo colore (di base verde acqua): lo si tiene chiaro come altrove. */
const propsSoloSito = { activeThumbColor: tema.colori.testo } as object;

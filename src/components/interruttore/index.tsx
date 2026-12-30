// Interruttore con la sua scritta: acceso in oro. Tutta la riga si tocca.
// Su iPhone e Android la riga è l'interruttore per lo screen reader ("Promemoria, interruttore,
// attivo") e la levetta è nascosta. Sul sito il controllo è la levetta stessa (un <input> con il
// nome completo, che si commuta con la barra spaziatrice); la riga resta cliccabile col mouse ma
// non prende il focus, così Tab si ferma una volta sola.
import { Platform, Pressable, Switch, View, type StyleProp, type ViewStyle } from 'react-native';

import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonnaAlMassimo } from '@/theme/scala-sito';

export type PropsInterruttore = {
  etichetta: string;
  descrizione?: string;
  acceso: boolean;
  onCambia: (acceso: boolean) => void;
  disattivato?: boolean;
  /** Il filo sotto, tra un interruttore e il successivo dello stesso gruppo, come nelle righe. */
  separatore?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Interruttore({
  etichetta,
  descrizione,
  acceso,
  onCambia,
  disattivato = false,
  separatore = false,
  style,
  testID,
}: PropsInterruttore) {
  const nome = descrizione ? `${etichetta}, ${descrizione}` : etichetta;
  const sulSito = Platform.OS === 'web';
  // Con il testo al massimo o lo zoom al 200% la levetta va sotto: accanto, "appuntamenti" si spezzava.
  const inColonna = useInColonnaAlMassimo();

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
          flexDirection: inColonna ? 'column' : 'row',
          alignItems: inColonna ? 'flex-start' : 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
          paddingVertical: tema.spazio.xs,
        },
        separatore && { borderBottomWidth: 1, borderBottomColor: tema.colori.bordo },
        disattivato && { opacity: tema.opacita.disattivato },
        style,
      ]}
    >
      <View
        style={{ ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }), gap: tema.spazio.xxs }}
      >
        <Testo stile="riga">{etichetta}</Testo>
        {descrizione ? <Testo stile="secondario">{descrizione}</Testo> : null}
      </View>
      <Levetta
        nome={nome}
        acceso={acceso}
        onCambia={onCambia}
        disattivato={disattivato}
        dentroUnaRiga
      />
    </Pressable>
  );
}

type PropsLevetta = {
  /** Il nome per lo screen reader: accanto la scritta c'è, ma non è collegata. */
  nome: string;
  acceso: boolean;
  onCambia: (acceso: boolean) => void;
  disattivato?: boolean;
  /** Su iPhone e Android l'interruttore è la riga intera: la levetta si nasconde allo screen reader. */
  dentroUnaRiga?: boolean;
  testID?: string;
};

/** La sola levetta, per una riga che si apre toccandola e si accende dalla levetta (Avvisi). */
export function Levetta({
  nome,
  acceso,
  onCambia,
  disattivato = false,
  dentroUnaRiga = false,
  testID = 'interruttore-levetta',
}: PropsLevetta) {
  const nascosta = dentroUnaRiga && Platform.OS !== 'web';
  return (
    <Switch
      testID={testID}
      value={acceso}
      onValueChange={onCambia}
      disabled={disattivato}
      // Spento, il binario è bordo-forte (3:1 sul fondo): con superficie-alta quasi non si vedeva.
      trackColor={{ false: tema.colori.bordoForte, true: tema.colori.oro }}
      thumbColor={tema.colori.testo}
      ios_backgroundColor={tema.colori.bordoForte}
      {...(Platform.OS === 'web' ? propsSoloSito : {})}
      {...(nascosta
        ? {
            accessible: false,
            importantForAccessibility: 'no-hide-descendants' as const,
            accessibilityElementsHidden: true,
          }
        : { accessibilityLabel: nome })}
    />
  );
}

/** Sul sito il pallino acceso ha un suo colore (di base verde acqua): lo si tiene chiaro come altrove. */
const propsSoloSito = { activeThumbColor: tema.colori.testo } as object;

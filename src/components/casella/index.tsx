// Casella da spuntare: consensi e scelte sì/no dentro un modulo. Tutta la riga si tocca.
// Sul sito si spunta anche con la barra spaziatrice, come una casella HTML (react-native-web la
// dà solo ai pulsanti), e un errore collegato (`idErrore`) arriva al lettore di schermo.
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

/** Lato del quadratino: abbastanza grande da vedersi, l'area da toccare è tutta la riga. */
export const latoCasella = 24;

export type PropsCasella = {
  etichetta: string;
  selezionata: boolean;
  onCambia: (selezionata: boolean) => void;
  disattivata?: boolean;
  /** `nativeID` del messaggio d'errore della casella (per esempio "accetta i termini"), se c'è. */
  idErrore?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Casella({
  etichetta,
  selezionata,
  onCambia,
  disattivata = false,
  idErrore,
  style,
  testID,
}: PropsCasella) {
  return (
    <Pressable
      testID={testID}
      onPress={() => onCambia(!selezionata)}
      onKeyDown={
        Platform.OS === 'web'
          ? (evento: { key?: string; repeat?: boolean; preventDefault?: () => void }) => {
              if (evento.key !== ' ' || disattivata) return;
              // Senza, la barra spaziatrice farebbe anche scorrere la pagina.
              evento.preventDefault?.();
              // Tenendo premuto il tasto la casella cambia una volta sola, come quella HTML.
              if (evento.repeat) return;
              onCambia(!selezionata);
            }
          : undefined
      }
      disabled={disattivata}
      accessibilityRole="checkbox"
      accessibilityLabel={etichetta}
      aria-checked={selezionata}
      aria-disabled={disattivata}
      {...ariaSito({ 'aria-invalid': Boolean(idErrore), 'aria-describedby': idErrore })}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.s,
          minHeight: tema.misura.areaToccabileMinima,
          // Una scritta su due righe non tocca la casella sotto.
          paddingVertical: tema.spazio.xxs,
        },
        disattivata && { opacity: tema.opacita.disattivato },
        style,
      ]}
    >
      <View
        testID="casella-quadrato"
        style={{
          width: latoCasella,
          height: latoCasella,
          borderRadius: tema.raggio.blocco,
          borderWidth: selezionata ? 0 : 2,
          borderColor: tema.colori.bordoForte,
          backgroundColor: selezionata ? tema.colori.oro : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selezionata ? <Icona nome="spunta" peso="bold" colore="suOro" decorativa /> : null}
      </View>
      <Testo style={{ flex: 1 }}>{etichetta}</Testo>
    </Pressable>
  );
}

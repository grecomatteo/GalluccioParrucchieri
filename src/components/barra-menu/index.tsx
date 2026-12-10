// Barra del menu: pillola galleggiante in basso con quattro voci, icona e nome.
// La voce attiva ha l'icona piena e il nome chiaro. Non sa nulla della navigazione: riceve le voci
// e dice quale è stata toccata, così la usano sia il menu del cliente sia quello del gestionale.
// Per lo screen reader: su iPhone e Android è una barra di schede (come quella di sistema); sul
// sito è una navigazione fatta di collegamenti, con la pagina aperta segnata da aria-current.
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona, type NomeIcona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export type VoceMenu<Chiave extends string = string> = {
  chiave: Chiave;
  nome: string;
  icona: NomeIcona;
};

export type PropsBarraMenu<Chiave extends string> = {
  voci: readonly VoceMenu<Chiave>[];
  attiva: Chiave;
  onSeleziona: (chiave: Chiave) => void;
  style?: StyleProp<ViewStyle>;
};

export function BarraMenu<Chiave extends string>({
  voci,
  attiva,
  onSeleziona,
  style,
}: PropsBarraMenu<Chiave>) {
  const sulSito = Platform.OS === 'web';
  return (
    <View
      testID="barra-menu"
      accessibilityRole={sulSito ? undefined : 'tablist'}
      role={sulSito ? 'navigation' : undefined}
      style={[
        {
          flexDirection: 'row',
          minHeight: tema.misura.barraMenu,
          borderRadius: tema.raggio.pannello,
          backgroundColor: tema.colori.superficie,
          borderWidth: 1,
          borderColor: tema.colori.bordo,
          paddingHorizontal: tema.spazio.xs,
          boxShadow: tema.ombra.sospeso,
        },
        style,
      ]}
    >
      {voci.map((voce, indice) => {
        const eAttiva = voce.chiave === attiva;
        return (
          <Pressable
            key={voce.chiave}
            testID={`menu-${voce.chiave}`}
            onPress={() => onSeleziona(voce.chiave)}
            accessibilityRole={sulSito ? 'link' : 'tab'}
            accessibilityLabel={voce.nome}
            // VoiceOver e il sito dicono già la posizione; TalkBack no.
            accessibilityHint={
              Platform.OS === 'android' ? `${indice + 1} di ${voci.length}` : undefined
            }
            aria-selected={sulSito ? undefined : eAttiva}
            {...ariaSito({ 'aria-current': eAttiva ? 'page' : undefined })}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: tema.misura.areaToccabileMinima,
              // Sul sito l'anello del fuoco segue questo raggio, dentro la pillola.
              borderRadius: tema.raggio.riga,
              alignItems: 'center',
              justifyContent: 'center',
              gap: tema.spazio.xxs,
              paddingVertical: tema.spazio.xs,
              opacity: pressed ? opacitaVocePremuta : 1,
            })}
          >
            <Icona
              nome={voce.icona}
              misura="menu"
              peso={eAttiva ? 'fill' : 'regular'}
              colore={eAttiva ? 'testo' : 'testoSecondario'}
              decorativa
            />
            <Testo
              stile="secondario"
              colore={eAttiva ? 'testo' : 'testoSecondario'}
              numberOfLines={1}
              maxFontSizeMultiplier={scalaMassimaNomeVoce}
            >
              {voce.nome}
            </Testo>
          </Pressable>
        );
      })}
    </View>
  );
}

const opacitaVocePremuta = 0.6;

/**
 * Il nome della voce cresce fino al 150%: oltre non starebbe in un quarto di schermo. Chi usa testi
 * più grandi ha comunque l'icona e il nome letto dallo screen reader (come fa iOS nella barra delle schede).
 */
export const scalaMassimaNomeVoce = 1.5;

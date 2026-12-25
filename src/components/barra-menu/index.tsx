// Barra del menu: pillola di vetro che galleggia in basso, con le sole icone (Matteo, 24/12/2026).
// La voce attiva ha l'icona piena; il nome lo legge lo screen reader. Non sa nulla della navigazione: riceve le voci
// e dice quale è stata toccata, così la usano sia il menu del cliente sia quello del gestionale.
// Per lo screen reader: su iPhone e Android è una barra di schede (come quella di sistema); sul
// sito è una navigazione fatta di collegamenti, con la pagina aperta segnata da aria-current.
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona, type NomeIcona } from '@/components/icona';
import { Vetro } from '@/components/vetro';
import { tema, useFinestra } from '@/theme';
import { larghezzaInColonna } from '@/theme/scala-sito';

export type VoceMenu<Chiave extends string = string> = {
  chiave: Chiave;
  nome: string;
  icona: NomeIcona;
};

export type PropsBarraMenu<Chiave extends string> = {
  voci: readonly VoceMenu<Chiave>[];
  attiva: Chiave;
  onSeleziona: (chiave: Chiave) => void;
  /** La scheda che le scorre sotto, da sfocare su Android (`SottoIlVetro`). */
  sopra?: string;
  style?: StyleProp<ViewStyle>;
};

export function BarraMenu<Chiave extends string>({
  voci,
  attiva,
  onSeleziona,
  sopra,
  style,
}: PropsBarraMenu<Chiave>) {
  const sulSito = Platform.OS === 'web';
  const strettissima = useBarraStrettissima();
  return (
    <View
      testID="barra-menu"
      accessibilityRole={sulSito ? undefined : 'tablist'}
      role={sulSito ? 'navigation' : undefined}
      style={[
        {
          flexDirection: 'row',
          minHeight: tema.misura.barraMenu,
          borderRadius: tema.raggio.pillola,
          paddingHorizontal: strettissima ? 0 : tema.spazio.xs,
          boxShadow: tema.ombra.sospeso,
        },
        style,
      ]}
    >
      <Vetro sopra={sopra} />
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
              borderRadius: tema.raggio.pillola,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? tema.opacita.premuto : 1,
            })}
          >
            <Icona nome={voce.icona} misura="menu" peso={eAttiva ? 'fill' : 'regular'} decorativa />
          </Pressable>
        );
      })}
    </View>
  );
}

// Dopo la ripresa dell'HTML statico: il menu è in ogni pagina.
function useBarraStrettissima(): boolean {
  const { larghezza } = useFinestra();
  return larghezza !== null && larghezza < larghezzaInColonna;
}

/** Margine ai lati della barra: più piccolo nella finestra strettissima, così ogni voce resta di 44 punti. */
export function useMargineBarraMenu(): number {
  return useBarraStrettissima() ? tema.spazio.xs : tema.spazio.margineSchermata;
}

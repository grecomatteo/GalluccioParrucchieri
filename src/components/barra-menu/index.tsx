// Barra del menu: pillola galleggiante in basso con quattro voci, icona e nome.
// La voce attiva ha l'icona piena e il nome chiaro. Non sa nulla della navigazione: riceve le voci
// e dice quale è stata toccata, così la usano sia il menu del cliente sia quello del gestionale.
// Per lo screen reader: su iPhone e Android è una barra di schede (come quella di sistema); sul
// sito è una navigazione fatta di collegamenti, con la pagina aperta segnata da aria-current.
import { Platform, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Icona, type NomeIcona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema, useFinestra } from '@/theme';
import { larghezzaInColonna, useScalaTesto } from '@/theme/scala-sito';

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
  const soloIcone = useSoloIcone();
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
          borderRadius: tema.raggio.pannello,
          backgroundColor: tema.colori.superficie,
          borderWidth: 1,
          borderColor: tema.colori.bordo,
          paddingHorizontal: strettissima ? 0 : tema.spazio.xs,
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
              opacity: pressed ? tema.opacita.premuto : 1,
            })}
          >
            <Icona
              nome={voce.icona}
              misura="menu"
              peso={eAttiva ? 'fill' : 'regular'}
              colore={eAttiva ? 'testo' : 'testoSecondario'}
              decorativa
            />
            {soloIcone ? null : (
              <Testo
                stile="secondario"
                colore={eAttiva ? 'testo' : 'testoSecondario'}
                numberOfLines={1}
                maxFontSizeMultiplier={scalaMassimaNomeVoce}
              >
                {voce.nome}
              </Testo>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Il nome della voce cresce fino al 150%: oltre non starebbe in un quarto di schermo. Chi usa testi
 * più grandi ha comunque l'icona e il nome letto dallo screen reader (come fa iOS nella barra delle schede).
 */
export const scalaMassimaNomeVoce = 1.5;

/**
 * Vero quando i quattro nomi non stanno in riga: con meno di 240 punti di finestra a testo
 * normale (sito con lo zoom al 200%, o telefono stretto con il testo ingrandito) si toccavano o
 * finivano con i puntini (report di prova 0.3.0, P7). Restano le icone, che lo screen reader
 * legge con il loro nome.
 */
function useSoloIcone(): boolean {
  const { larghezza } = useFinestra();
  const scala = Math.min(useScalaTesto(), scalaMassimaNomeVoce);
  return larghezza !== null && larghezza / scala < larghezzaInColonna;
}

// Dopo la ripresa dell'HTML statico, a differenza di quella di scala-sito: il menu è in ogni pagina.
function useBarraStrettissima(): boolean {
  const { larghezza } = useFinestra();
  return larghezza !== null && larghezza < larghezzaInColonna;
}

/** Margine ai lati della barra: più piccolo nella finestra strettissima, così ogni voce resta di 44 punti. */
export function useMargineBarraMenu(): number {
  return useBarraStrettissima() ? tema.spazio.xs : tema.spazio.margineSchermata;
}

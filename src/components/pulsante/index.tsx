// Pulsante: principale (oro, uno per schermata), secondario, di pericolo (sempre con una conferma),
// e `suOro`: il principale scuro delle schermate con il fondo oro (la conferma della prenotazione).
// Altezza minima e non fissa: con il testo grande il pulsante cresce invece di tagliare la scritta.
import { ActivityIndicator, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { useDentroPannello } from '@/components/pannello/tono';
import type { StatoPressione } from '@/components/stato-pressione';
import { Testo } from '@/components/testo';
import { scalaMassimaControlli } from '@/theme/scala-sito';
import { tema, type NomeColore } from '@/theme';

export type VariantePulsante = 'principale' | 'secondario' | 'pericolo' | 'suOro';

type Aspetto = {
  fondo: NomeColore | 'trasparente';
  /** Sotto il mouse, sul sito (DESIGN.md, "Mouse e tastiera"). */
  sopra: NomeColore;
  premuto: NomeColore;
  bordo?: NomeColore;
  testo: NomeColore;
  altezza: number;
};

const aspetto: Record<VariantePulsante, Aspetto> = {
  principale: {
    fondo: 'oro',
    sopra: 'oroAcceso',
    premuto: 'oro',
    testo: 'suOro',
    altezza: tema.misura.pulsantePrincipale,
  },
  secondario: {
    fondo: 'superficie',
    sopra: 'superficieAlta',
    premuto: 'superficieAlta',
    bordo: 'bordo',
    testo: 'testo',
    altezza: tema.misura.pulsanteSecondario,
  },
  suOro: {
    fondo: 'suOro',
    sopra: 'superficieAlta',
    premuto: 'superficieAlta',
    testo: 'testo',
    altezza: tema.misura.pulsantePrincipale,
  },
  pericolo: {
    fondo: 'trasparente',
    sopra: 'pericoloSfondo',
    premuto: 'pericoloSfondo',
    bordo: 'pericolo',
    testo: 'pericolo',
    altezza: tema.misura.pulsanteSecondario,
  },
};

/** Dentro un pannello, che ha già il fondo `superficie`. */
const secondarioNelPannello: Aspetto = {
  ...aspetto.secondario,
  fondo: 'superficieAlta',
  sopra: 'bordoForte',
  premuto: 'bordoForte',
  bordo: 'bordoForte',
};

export type PropsPulsante = {
  titolo: string;
  onPress: () => void;
  variante?: VariantePulsante;
  icona?: NomeIcona;
  /** Più alto, a tutta larghezza e con la scritta più grande: l'unica cosa da fare nella pagina. */
  grande?: boolean;
  disattivato?: boolean;
  /** Mostra l'attesa al posto della scritta e non risponde ai tocchi; la misura non cambia. */
  inCaricamento?: boolean;
  /** Nome per lo screen reader se diverso dalla scritta (per esempio "Elimina l'account di Marco"). */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function Pulsante({
  titolo,
  onPress,
  variante = 'principale',
  icona,
  grande = false,
  disattivato = false,
  inCaricamento = false,
  etichetta,
  style,
  testID,
}: PropsPulsante) {
  const nelPannello = useDentroPannello();
  const a = nelPannello && variante === 'secondario' ? secondarioNelPannello : aspetto[variante];
  const fermo = disattivato || inCaricamento;
  const coloreFondo = (nome: NomeColore | 'trasparente') =>
    nome === 'trasparente' ? 'transparent' : tema.colori[nome];

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={fermo}
      accessibilityRole="button"
      accessibilityLabel={etichetta ?? titolo}
      aria-disabled={fermo}
      aria-busy={inCaricamento}
      style={({ pressed, hovered }: StatoPressione) => [
        {
          minHeight: grande ? tema.misura.pulsanteGrande : a.altezza,
          width: grande ? '100%' : undefined,
          minWidth: tema.misura.areaToccabileMinima,
          // Mai più largo del suo spazio: con il testo grande il titolo va a capo.
          maxWidth: '100%',
          paddingHorizontal: tema.spazio.l,
          paddingVertical: tema.spazio.s,
          borderRadius: tema.raggio.riga,
          borderWidth: a.bordo ? 1 : 0,
          borderColor: a.bordo ? tema.colori[a.bordo] : undefined,
          backgroundColor: coloreFondo(
            fermo ? a.fondo : pressed ? a.premuto : hovered ? a.sopra : a.fondo,
          ),
          alignItems: 'center',
          justifyContent: 'center',
        },
        pressed && !fermo && variante === 'principale' && { opacity: tema.opacita.premutoPieno },
        disattivato && { opacity: tema.opacita.disattivato },
        style,
      ]}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.xs,
          maxWidth: '100%',
          opacity: inCaricamento ? 0 : 1,
        }}
      >
        {icona ? (
          <Icona
            nome={icona}
            misura={grande ? 'menu' : 'riga'}
            peso="bold"
            colore={a.testo}
            decorativa
          />
        ) : null}
        <Testo
          stile={grande ? 'pulsanteGrande' : 'pulsante'}
          colore={a.testo}
          maxFontSizeMultiplier={scalaMassimaControlli}
          style={{ textAlign: 'center', flexShrink: 1 }}
        >
          {titolo}
        </Testo>
      </View>
      {inCaricamento ? (
        <ActivityIndicator
          testID="pulsante-in-caricamento"
          color={tema.colori[a.testo]}
          style={{ position: 'absolute' }}
        />
      ) : null}
    </Pressable>
  );
}

// Una scritta dentro il disegno della carta: scala con la carta e non con il testo di sistema.
// Le stesse informazioni stanno fuori dalla carta, in testo normale che cresce.
import { Testo, type PropsTesto } from '@/components/testo';
import { stileTestoRidotto, tema, type NomeStile } from '@/theme';

type Props = Omit<PropsTesto, 'stile'> & {
  stile: NomeStile;
  /** Misura in punti, già scalata. */
  misura: number;
  /** Punti tra le lettere, se non bastano quelli dello stile (nome stretto accanto al logo). */
  spaziatura?: number;
};

export function Scritta({ stile, misura, spaziatura, style, ...props }: Props) {
  const base = tema.testo[stile].stile.fontSize ?? misura;
  return (
    <Testo
      {...props}
      stile={stile}
      maxFontSizeMultiplier={1}
      style={[
        stileTestoRidotto(stile, misura / base),
        // eslint-disable-next-line no-restricted-syntax -- calcolata dalla spaziatura dei token (spaziaturaNome)
        spaziatura !== undefined && { letterSpacing: spaziatura },
        style,
      ]}
    />
  );
}

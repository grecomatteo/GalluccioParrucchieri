// Marchi di Apple, Google, WhatsApp e Instagram: solo i file ufficiali di `assets/marchi/`, alle
// proporzioni che chiedono le loro regole (vedi assets/marchi/README.md). Sono sempre decorativi:
// il nome lo dà il pulsante che li contiene.
import { Image } from 'expo-image';

import { tema } from '@/theme';

const file = {
  apple: require('../../../assets/marchi/apple.png'),
  google: require('../../../assets/marchi/google.png'),
  whatsapp: require('../../../assets/marchi/whatsapp.png'),
  instagram: require('../../../assets/marchi/instagram.png'),
} as const;

export type NomeMarchio = keyof typeof file;

/**
 * Misura del marchio dentro il suo pulsante:
 * - Apple: il file del logo è alto quanto il pulsante (ha già il margine giusto intorno al logo);
 * - Google: la "G" è metà del lato, come nel pulsante a sola icona di Google;
 * - WhatsApp e Instagram: come le icone delle tessere.
 */
export function misuraMarchio(nome: NomeMarchio, latoPulsante: number): number {
  if (nome === 'apple') return latoPulsante;
  if (nome === 'google') return latoPulsante / 2;
  return tema.misura.iconaTessera;
}

export function Marchio({
  nome,
  latoPulsante = tema.misura.pulsanteAccesso,
  misura,
}: {
  nome: NomeMarchio;
  latoPulsante?: number;
  /** Accanto a icone di un'altra misura (le righe di un elenco): grande come loro. */
  misura?: number;
}) {
  const lato = misura ?? misuraMarchio(nome, latoPulsante);
  return (
    <Image
      testID={`marchio-${nome}`}
      source={file[nome]}
      style={{ width: lato, height: lato }}
      contentFit="contain"
      accessible={false}
      aria-hidden
    />
  );
}

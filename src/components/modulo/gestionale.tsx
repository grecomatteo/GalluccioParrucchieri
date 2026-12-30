// Una pagina di lavoro del gestionale (moduli, elenchi del Salone): `SchermataModulo` che sa quanto
// spazio lasciare sotto, perché il menu del gestionale resta visibile sotto i 900 punti.
import { useSpazioSottoIlMenu } from '@/lib/navigazione/menu-cliente';

import { SchermataModulo, type PropsModulo } from './index';

export function ModuloGestionale(props: Omit<PropsModulo, 'spazioInFondo'>) {
  return <SchermataModulo {...props} spazioInFondo={useSpazioSottoIlMenu()} />;
}

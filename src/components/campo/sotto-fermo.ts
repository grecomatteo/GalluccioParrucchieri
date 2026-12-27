// Quello che sta sotto un campo (errore, avviso, aiuto) non cambia mentre si sta toccando altro.
// Sul sito il campo perde il fuoco appena si preme, prima del rilascio: se in quel momento compare un
// errore la pagina scende, il rilascio cade su un altro punto e il tocco va a vuoto (0.5.0-P3). Si
// tiene quindi il testo di prima fino alla fine del tocco. Sui telefoni l'app non ne ha bisogno: un
// tocco su un pulsante non toglie il fuoco al campo.
import { useState } from 'react';
import { Platform } from 'react-native';

/** Un tocco finisce anche trascinando, con il menu del tasto destro o uscendo dalla finestra. */
const fineDelTocco = ['mouseup', 'dragend', 'contextmenu', 'blur'] as const;

/** Anche i campi mandano "blur": conta solo quello della finestra. */
const eFinito = (evento: Event) => evento.type !== 'blur' || evento.target === evento.currentTarget;

let premuto = false;

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  ascoltaITocchi(window);
}

/** Tiene conto del tasto premuto: sul sito anche il tocco di un dito passa di qui. */
function ascoltaITocchi(finestra: Window) {
  finestra.addEventListener(
    'mousedown',
    () => {
      premuto = true;
    },
    true,
  );
  for (const fine of fineDelTocco) {
    finestra.addEventListener(
      fine,
      (evento) => {
        if (eFinito(evento)) premuto = false;
      },
      true,
    );
  }
}

/** Esegue `poi` quando il tocco in corso è finito, clic compreso. false se non c'è nessun tocco. */
function dopoIlTocco(poi: () => void): boolean {
  if (!premuto) return false;
  const finito = (evento: Event) => {
    if (!eFinito(evento)) return;
    for (const fine of fineDelTocco) window.removeEventListener(fine, finito, true);
    // Il clic arriva subito dopo il rilascio: prima deve trovare la pagina ferma.
    setTimeout(poi, 0);
  };
  for (const fine of fineDelTocco) window.addEventListener(fine, finito, true);
  return true;
}

/**
 * Il valore da mostrare e la funzione da chiamare all'uscita dal campo: se si sta toccando altro, il
 * valore resta quello di prima finché il tocco non finisce.
 */
export function useSottoFermo<T>(valore: T): [mostrato: T, trattieni: () => void] {
  const [fermo, setFermo] = useState<{ valore: T } | null>(null);
  const trattieni = () => {
    if (dopoIlTocco(() => setFermo(null))) setFermo({ valore });
  };
  return [fermo ? fermo.valore : valore, trattieni];
}

// Un invio che ci mette più del normale: dopo qualche secondo si dice perché, invece di lasciare
// solo il pulsante che gira. Oltre il tempo massimo arriva l'errore (src/lib/tempo-massimo.ts).
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { tema } from '@/theme';

/** Con una rete normale la risposta arriva prima, e la scritta non si vede mai. */
const primaDiDirlo = 4000;

/** Vero se `inCorso` dura da più di qualche secondo. */
export function useAttesaLunga(inCorso: boolean): boolean {
  const [lunga, setLunga] = useState(false);
  if (!inCorso && lunga) setLunga(false);
  useEffect(() => {
    if (!inCorso) return;
    const timer = setTimeout(() => setLunga(true), primaDiDirlo);
    return () => clearTimeout(timer);
  }, [inCorso]);
  return inCorso && lunga;
}

export function AvvisoAttesaLunga() {
  return (
    <View style={{ borderRadius: tema.raggio.controllo, backgroundColor: tema.colori.superficie }}>
      <AvvisoInLinea tipo="informazione">
        La rete è lenta: aspetta ancora qualche secondo.
      </AvvisoInLinea>
    </View>
  );
}

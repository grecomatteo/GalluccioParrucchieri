// Prendere una foto in un modulo del gestionale (barbiere, lavoro, prodotto): i due pulsanti, l'avviso
// se manca il permesso della fotocamera e lo stato di chi aspetta. Come si sceglie e si prepara è in
// `src/lib/gestionale/foto.ts`.
import { useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Pulsante } from '@/components/pulsante';
import type { FotoScelta } from '@/lib/gestionale';
import {
  fotocameraDisponibile,
  scegliFoto,
  type MisuraFoto,
  type OrigineFoto,
} from '@/lib/gestionale/foto';
import { tema } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

/** Il permesso negato: si può ancora chiedere, o si dà solo dalle impostazioni del telefono. */
export type PermessoMancante = 'chiedi' | 'impostazioni' | null;

type Presa = { foto: FotoScelta; errore?: undefined } | { foto: null; errore: string };

const nonSiApre = 'La foto non si apre: scegline un’altra.';

/** Una foto per volta: un secondo tocco mentre la prima si prepara non fa niente. */
export function usePrendiFoto(misura: MisuraFoto, onEsito: (esito: Presa) => void) {
  const [permesso, setPermesso] = useState<PermessoMancante>(null);
  const [preparando, setPreparando] = useState(false);
  const occupato = useRef(false);

  async function prendi(origine: OrigineFoto) {
    if (occupato.current) return;
    occupato.current = true;
    setPermesso(null);
    setPreparando(true);
    try {
      const esito = await scegliFoto(origine, misura);
      if (esito.tipo === 'foto') onEsito({ foto: esito.foto });
      else if (esito.tipo === 'permesso') setPermesso(esito.perSempre ? 'impostazioni' : 'chiedi');
      else if (esito.tipo === 'non_letta') onEsito({ foto: null, errore: nonSiApre });
      else if (esito.tipo === 'troppo_piccola')
        onEsito({
          foto: null,
          errore: 'La foto è troppo piccola e si vedrebbe sgranata: scegline una più grande.',
        });
    } catch {
      onEsito({ foto: null, errore: nonSiApre });
    } finally {
      occupato.current = false;
      setPreparando(false);
    }
  }

  return { prendi, preparando, permesso };
}

/** "Fotocamera" (solo dove c'è) e "Galleria", o "Scegli una foto" sul sito. */
export function PulsantiFoto({
  disattivati,
  onScegli,
}: {
  disattivati: boolean;
  onScegli: (origine: OrigineFoto) => void;
}) {
  const web = Platform.OS === 'web';
  // Con il testo ingrandito i due pulsanti vanno uno sotto l'altro, prima che la scritta si tagli.
  const larghezza = 160 * Math.max(1, useScalaTesto());
  const posto = { flexGrow: 1, flexBasis: larghezza, maxWidth: '100%' } as const;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
      {fotocameraDisponibile() ? (
        <View style={posto}>
          <Pulsante
            titolo="Fotocamera"
            etichetta="Scatta una foto con la fotocamera"
            variante="secondario"
            icona="fotocamera"
            onPress={() => onScegli('fotocamera')}
            disattivato={disattivati}
            testID="scatta-foto"
          />
        </View>
      ) : null}
      <View style={posto}>
        <Pulsante
          titolo={web ? 'Scegli una foto' : 'Galleria'}
          etichetta={web ? undefined : 'Scegli una foto dalla galleria'}
          variante="secondario"
          icona="immagine"
          onPress={() => onScegli('galleria')}
          disattivato={disattivati}
          testID="scegli-foto"
        />
      </View>
    </View>
  );
}

/** Perché la fotocamera non parte e come rimediare; la galleria non chiede permessi. */
export function PermessoFotocamera({ permesso }: { permesso: PermessoMancante }) {
  if (!permesso) return null;
  return (
    <View style={{ gap: tema.spazio.xs }} testID="permesso-fotocamera">
      <AvvisoInLinea tipo="informazione">
        {permesso === 'impostazioni'
          ? 'Per scattare una foto serve il permesso della fotocamera: lo dai dalle impostazioni del telefono. Intanto puoi sceglierne una dalla galleria.'
          : 'Per scattare una foto serve il permesso della fotocamera. Puoi anche sceglierne una dalla galleria.'}
      </AvvisoInLinea>
      {permesso === 'impostazioni' ? (
        <AzioneTesto
          titolo="Apri le impostazioni"
          colore="oro"
          aFilo="sinistra"
          onPress={() => void Linking.openSettings().catch(() => undefined)}
          testID="apri-impostazioni"
        />
      ) : null}
    </View>
  );
}

// "Lo accendo?": da qui l'app scrive da sola a molte persone, quindi prima si rilegge il messaggio
// (T5-14). Lo aprono la levetta dell'elenco e "Salva avviso" quando il modulo passa ad acceso.
import { useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import {
  testoDaQuando,
  testoQuandoParte,
  type AvvisoPronto,
  type useMinutoSalone,
} from '@/lib/gestionale';
import { avvisiAttivi } from '@/lib/gestionale/avvisi-attivi';
import { tema } from '@/theme';

import { AnteprimaAvviso } from './anteprima';

export function PannelloAccendi({
  avviso,
  orologio,
  inCorso,
  fermo,
  altro,
  onAccendi,
  onAltro,
  onChiudi,
}: {
  /** L'avviso come partirebbe; `null` se il pannello è chiuso. */
  avviso: AvvisoPronto | null;
  orologio: ReturnType<typeof useMinutoSalone>;
  inCorso: boolean;
  /** Senza rete non si accende niente. */
  fermo: boolean;
  /** Il secondo pulsante, che porta al testo. */
  altro: string;
  onAccendi: (avviso: AvvisoPronto) => void;
  onAltro: (avviso: AvvisoPronto) => void;
  onChiudi: () => void;
}) {
  // Mentre il pannello si chiude resta il contenuto di prima.
  const [ultimo, setUltimo] = useState(avviso);
  if (avviso && avviso !== ultimo) setUltimo(avviso);
  return (
    <PannelloDalBasso
      visibile={avviso !== null}
      onChiudi={onChiudi}
      chiudibile={!inCorso}
      titolo="Lo accendo?"
    >
      {ultimo ? (
        <View style={{ gap: tema.spazio.m }} testID="pannello-accendi">
          <AnteprimaAvviso avviso={ultimo} />
          <Testo colore="testoSecondario">
            {[
              `${testoQuandoParte(ultimo)}.`,
              testoDaQuando(ultimo.tipo, ultimo.ora, orologio.adesso, orologio.fuso),
            ]
              .filter(Boolean)
              .join(' ')}
          </Testo>
          {avvisiAttivi ? null : (
            <AvvisoInLinea tipo="informazione">
              Si potrà accendere con il prossimo aggiornamento. Intanto puoi preparare il testo.
            </AvvisoInLinea>
          )}
          <Pulsante
            titolo="Sì, accendi"
            inCaricamento={inCorso}
            disattivato={fermo || !avvisiAttivi}
            onPress={() => {
              if (avviso) onAccendi(avviso);
            }}
            testID="conferma-accendi"
          />
          <Pulsante
            titolo={altro}
            variante="secondario"
            disattivato={inCorso}
            onPress={() => {
              if (avviso) onAltro(avviso);
            }}
            testID="torna-al-testo"
          />
        </View>
      ) : null}
    </PannelloDalBasso>
  );
}

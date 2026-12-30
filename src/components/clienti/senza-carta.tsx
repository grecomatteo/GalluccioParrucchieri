// "Non vuole la carta": chi non ha l'app può dire di no alla carta fedeltà, che per lui nasce da sola
// (GDPR art. 21, migrazione 0106). Il pannello dice prima cosa si cancella; lo stesso pannello la
// ridà, vuota, a chi cambia idea.
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import {
  anteprimaSenzaCarta,
  esitoIncerto,
  testoErroreCarta,
  useCambiaCartaSenzaApp,
  useSoloLettura,
  type CartaCliente,
} from '@/lib/gestionale';
import { tema } from '@/theme';

type Props = {
  cliente: string;
  fuso: string;
  adesso: Date;
  onChiudi: () => void;
  onEsito: (testo: string, errore: boolean) => void;
};

/**
 * La carta com'era quando si è aperto il pannello; null se non ce l'ha già, e allora la si ridà.
 * Non segue le riletture: dopo un esito incerto la domanda si capovolgerebbe sotto il dito.
 */
type DomandaCarta = { carta: CartaCliente | null };

export function PannelloSenzaCarta({
  domanda,
  ...resto
}: Props & { domanda: DomandaCarta | null }) {
  const [occupato, setOccupato] = useState(false);
  return (
    <PannelloDalBasso
      visibile={domanda !== null}
      onChiudi={resto.onChiudi}
      chiudibile={!occupato}
      titolo={domanda?.carta === null ? 'Ridare la carta?' : 'Togliere la carta?'}
    >
      {domanda ? <Domanda {...resto} carta={domanda.carta} onOccupato={setOccupato} /> : null}
    </PannelloDalBasso>
  );
}

function Domanda({
  cliente,
  carta,
  fuso,
  adesso,
  onChiudi,
  onEsito,
  onOccupato,
}: Props & DomandaCarta & { onOccupato: (occupato: boolean) => void }) {
  const cambia = useCambiaCartaSenzaApp();
  const soloLettura = useSoloLettura();
  const [errore, setErrore] = useState<string | null>(null);
  const inVolo = useRef(false);
  const siToglie = carta !== null;
  const spento = soloLettura && !errore;

  function manda() {
    if (inVolo.current) return;
    inVolo.current = true;
    setErrore(null);
    onOccupato(true);
    // Ripetere è sicuro: se la prima volta era arrivato, la scelta è già quella.
    cambia.mutate(
      { cliente, conCarta: !siToglie },
      {
        onSuccess: () =>
          onEsito(
            siToglie ? 'Carta tolta, con i suoi timbri.' : 'Ha di nuovo la carta, da zero timbri.',
            false,
          ),
        onError: (e) => {
          const testo = testoErroreCarta(e, fuso, adesso);
          if (esitoIncerto(e)) setErrore(testo);
          else onEsito(testo, true);
        },
        onSettled: () => {
          inVolo.current = false;
          onOccupato(false);
        },
      },
    );
  }

  return (
    <View style={{ gap: tema.spazio.m }} testID="domanda-senza-carta">
      <Testo colore="testoSecondario" testID="anteprima-senza-carta">
        {carta
          ? anteprimaSenzaCarta(carta)
          : 'Solo se te lo chiede. La carta riparte da zero timbri.'}
      </Testo>
      {errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
      {spento && !cambia.isPending ? (
        <AvvisoInLinea tipo="informazione">Senza rete la carta non si può cambiare.</AvvisoInLinea>
      ) : null}
      <Pulsante
        titolo={siToglie ? 'Sì, togli la carta' : 'Sì, ridai la carta'}
        variante={siToglie ? 'pericolo' : 'principale'}
        onPress={manda}
        inCaricamento={cambia.isPending}
        disattivato={spento}
        testID="conferma-senza-carta"
      />
      <Pulsante
        titolo="Lascia com’è"
        variante="secondario"
        onPress={onChiudi}
        disattivato={cambia.isPending}
      />
    </View>
  );
}

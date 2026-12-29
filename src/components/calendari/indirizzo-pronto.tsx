// L'indirizzo appena nato: aprirlo nel calendario giusto o copiarlo. È l'unico posto in cui si vede.
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { comeAggiungere, type TipoCalendario } from '@/lib/gestionale';
import { tema } from '@/theme';

import { useDispositivo } from './dispositivo';

type Esito = 'copiato' | 'non-copiato' | 'non-aperto';

const testiEsito: Record<Esito, string> = {
  copiato: 'Indirizzo copiato.',
  'non-copiato': 'Non si è potuto copiare. Tieni premuto sull’indirizzo per selezionarlo.',
  'non-aperto': 'Non si è aperto nessun calendario. Copia l’indirizzo e incollalo lì.',
};

export function IndirizzoPronto({
  tipo,
  indirizzo,
  rigenerato,
  onUsato,
  onFatto,
}: {
  tipo: TipoCalendario;
  indirizzo: string;
  rigenerato: boolean;
  /** Copiato o aperto: da adesso il pannello si può chiudere anche toccando fuori. */
  onUsato: () => void;
  onFatto: () => void;
}) {
  const [esito, setEsito] = useState<Esito | null>(null);
  const { apri, spiegazione } = comeAggiungere(tipo, useDispositivo(), indirizzo);
  const copia = async () => {
    // Su Android l'indirizzo non compare nell'anteprima degli appunti: vale come una chiave.
    const riuscito = await Clipboard.setStringAsync(indirizzo, {
      android: { isSensitive: true },
    }).catch(() => false);
    setEsito(riuscito ? 'copiato' : 'non-copiato');
    if (riuscito) onUsato();
  };
  return (
    <View style={{ gap: tema.spazio.m }} testID="calendario-pronto">
      <Testo>{spiegazione}</Testo>
      {rigenerato ? (
        <Testo colore="testoSecondario">
          Togli dal calendario quello di prima: non si aggiorna più.
        </Testo>
      ) : null}
      <View
        style={{
          padding: tema.spazio.s,
          borderRadius: tema.raggio.controllo,
          backgroundColor: tema.colori.superficieAlta,
        }}
      >
        <Testo stile="secondario" colore="testo" selectable testID="calendario-indirizzo">
          {indirizzo}
        </Testo>
      </View>
      <Testo stile="secondario">
        Lo vedi solo adesso, e chi ce l’ha può leggere questi appuntamenti: non darlo a nessuno. Se
        lo perdi, ne fai un altro da “Crea un indirizzo nuovo”.
      </Testo>
      {esito ? (
        <AvvisoInLinea tipo={esito === 'copiato' ? 'informazione' : 'errore'}>
          {testiEsito[esito]}
        </AvvisoInLinea>
      ) : null}
      {apri ? (
        <Pulsante
          titolo={apri.titolo}
          icona="data"
          onPress={() => {
            setEsito(null);
            Linking.openURL(apri.url).then(onUsato, () => setEsito('non-aperto'));
          }}
          testID="calendario-apri"
        />
      ) : null}
      <Pulsante
        titolo="Copia l’indirizzo"
        variante={apri ? 'secondario' : 'principale'}
        onPress={() => void copia()}
        testID="calendario-copia"
      />
      <Pulsante titolo="Fatto" variante="secondario" onPress={onFatto} testID="calendario-fatto" />
    </View>
  );
}

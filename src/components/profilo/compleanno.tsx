// Card in cima al profilo quando manca la data di nascita (accesso con Google o Apple, o lasciata
// vuota alla registrazione) e offerte e sorprese sono accese: la chiede una volta. Gli auguri sono
// una sorpresa, quindi qui non si citano (T1-19): lo spiega l'informativa. "Non ora" la nasconde
// per sempre su questo dispositivo; la data resta modificabile dai dati personali.
import { View } from 'react-native';

import { IconaPrimaRiga } from '@/components/icona';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';

export function CardCompleanno({
  onAggiungi,
  onNonOra,
}: {
  onAggiungi: () => void;
  onNonOra: () => void;
}) {
  return (
    <View
      testID="card-compleanno"
      style={{
        gap: tema.spazio.m,
        padding: tema.spazio.l,
        borderRadius: tema.raggio.card,
        backgroundColor: tema.colori.superficie,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
      }}
    >
      <View style={{ flexDirection: 'row', gap: tema.spazio.s, alignItems: 'flex-start' }}>
        <IconaPrimaRiga accanto="riga" nome="data" colore="oro" decorativa />
        <View style={{ flex: 1, gap: tema.spazio.xxs }}>
          <Testo stile="riga" accessibilityRole="header">
            Ti manca la data di nascita
          </Testo>
          <Testo stile="secondario">
            Aggiungila per non perderti le sorprese del salone. Puoi cambiarla quando vuoi dai tuoi
            dati.
          </Testo>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
        <Pulsante titolo="Aggiungi la data" onPress={onAggiungi} />
        <Pulsante titolo="Non ora" variante="secondario" onPress={onNonOra} />
      </View>
    </View>
  );
}

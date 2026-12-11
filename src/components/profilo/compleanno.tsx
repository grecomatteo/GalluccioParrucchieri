// Card in cima al profilo quando manca la data di nascita (accesso con Google o Apple, o lasciata
// vuota alla registrazione) e gli auguri sono accesi: la chiede una volta, spiegando a cosa serve. "Non ora" la nasconde
// per sempre su questo dispositivo; la data resta modificabile dai dati personali.
import { View } from 'react-native';

import { Icona } from '@/components/icona';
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
        <Icona nome="compleanno" colore="oro" decorativa />
        <View style={{ flex: 1, gap: tema.spazio.xxs }}>
          <Testo stile="riga" accessibilityRole="header">
            Quando è il tuo compleanno?
          </Testo>
          <Testo stile="secondario">
            Così il giorno del tuo compleanno ti arrivano gli auguri. Puoi cambiarla quando vuoi dai
            tuoi dati.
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

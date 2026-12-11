// Schermata di un passo della prenotazione (schermate 10 – 12): testata "Passo N di 3" con la
// freccia, i trattini dei passi, il titolo grande e il contenuto che scorre. Il `piede` (il
// pulsante "Continua" o la barra di riepilogo) galleggia in basso e il contenuto lascia il suo
// spazio, così l'ultima riga non resta mai coperta. Sul telefono, durante i passi, il menu in basso
// non c'è (src/lib/navigazione/menu-cliente.tsx): è un percorso con un inizio e una fine.
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvanzamentoPassi } from '@/components/avanzamento-passi';
import { RigaSelezionabileSkeleton } from '@/components/riga-selezionabile';
import { GruppoSkeleton } from '@/components/skeleton';
import { Testata } from '@/components/testata';
import { Titolo } from '@/components/testo';
import { larghezzaColonna } from '@/lib/navigazione/colonna-cliente';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { tema, useLarghezza } from '@/theme';

export const passiPrenotazione = 3;

export type PropsSchermataPasso = {
  passo: number;
  /** "Cosa facciamo?": il punto interrogativo lo colora il `Titolo`. */
  titolo: string;
  onIndietro: () => void;
  children: ReactNode;
  piede?: ReactNode;
  testID?: string;
};

export function SchermataPasso({
  passo,
  titolo,
  onIndietro,
  children,
  piede,
  testID,
}: PropsSchermataPasso) {
  const { top, bottom } = useSafeAreaInsets();
  const inAlto = useMenuInAlto();
  const fascia = useLarghezza();
  const [altezzaPiede, setAltezzaPiede] = useState(0);
  const larghezza = larghezzaColonna(fascia, 'lettura');
  const margine = Math.max(bottom, tema.spazio.m);

  return (
    <View testID={testID} style={{ flex: 1, backgroundColor: tema.colori.sfondo }}>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          alignItems: 'center',
          paddingTop: inAlto ? tema.spazio.xl : top + tema.spazio.xs,
          paddingBottom: (piede ? altezzaPiede + tema.spazio.m : 0) + margine,
          paddingHorizontal: tema.spazio.margineSchermata,
        }}
      >
        <View style={{ width: '100%', maxWidth: larghezza, gap: tema.spazio.traGruppi }}>
          <View style={{ gap: tema.spazio.s }}>
            <Testata etichetta={`Passo ${passo} di ${passiPrenotazione}`} onIndietro={onIndietro} />
            <AvanzamentoPassi passo={passo} totale={passiPrenotazione} />
          </View>
          <Titolo livello="l">{titolo}</Titolo>
          {children}
        </View>
      </ScrollView>
      {piede ? (
        <View
          pointerEvents="box-none"
          onLayout={(e) => setAltezzaPiede(e.nativeEvent.layout.height)}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: margine,
            alignItems: 'center',
            paddingHorizontal: tema.spazio.margineSchermata,
          }}
        >
          <View style={{ width: '100%', maxWidth: larghezza }}>{piede}</View>
        </View>
      ) : null}
    </View>
  );
}

/** Mentre si legge la sessione salvata: testata, titolo e righe vuote, mai una schermata bianca. */
export function SchermataPassoSkeleton({ passo, titolo }: { passo: number; titolo: string }) {
  return (
    <SchermataPasso passo={passo} titolo={titolo} onIndietro={() => tornaIndietro('/')}>
      <GruppoSkeleton etichetta="Caricamento" style={{ gap: tema.spazio.s }}>
        {[0, 1, 2].map((i) => (
          <RigaSelezionabileSkeleton key={i} />
        ))}
      </GruppoSkeleton>
    </SchermataPasso>
  );
}

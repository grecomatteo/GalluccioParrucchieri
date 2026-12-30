// Schermata fuori dal menu con la testata: freccia per tornare indietro e l'etichetta al centro,
// poi (se serve) qualcosa sotto la testata, il titolo grande e il contenuto che scorre. Il `piede`
// (un pulsante o una barra) galleggia in basso e il contenuto lascia il suo spazio, così l'ultima
// riga non resta mai coperta; dietro il piede c'è il velo, come dietro la barra del menu. La usano i passi della prenotazione e gli appuntamenti.
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Intestazione, type PropsIntestazione } from '@/components/intestazione';
import { Testata } from '@/components/testata';
import { sfumaturaVelo, useMargineInAlto, VeloInFondo } from '@/components/zona-sicura';
import { larghezzaColonna, type TipoColonna } from '@/lib/navigazione/colonna-cliente';
import { useMenuInAlto } from '@/lib/navigazione/menu-cliente';
import { tema, useLarghezza } from '@/theme';

export type PropsSchermataTestata = {
  /** "Passo 1 di 2", "Home": il maiuscolo lo fa lo stile. Senza, c'è solo la freccia. */
  etichetta?: string;
  onIndietro: () => void;
  /** Sotto la testata, sopra il titolo (per esempio i trattini dei passi). */
  sottoLaTestata?: ReactNode;
  /** "Cosa facciamo?": il punto finale lo colora il `Titolo`. */
  titolo?: string;
  /** `l` solo per i passi di un percorso (`SchermataPasso`): le altre pagine hanno il titolo `m`. */
  livello?: PropsIntestazione['livello'];
  /** Sotto il titolo, vicina come nelle altre pagine: a cosa serve la pagina, com'è andata. */
  frase?: ReactNode;
  children: ReactNode;
  piede?: ReactNode;
  /** `contenuto` per una griglia di foto: su schermo largo usa tutto il posto. */
  tipo?: TipoColonna;
  /** Dove si è arrivati scorrendo e quanto si vede, per chi disegna solo quello che è in vista. */
  onScorri?: (y: number, altezza: number) => void;
  testID?: string;
};

export function SchermataTestata({
  etichetta,
  onIndietro,
  sottoLaTestata,
  titolo,
  livello,
  frase,
  children,
  piede,
  tipo = 'lettura',
  onScorri,
  testID,
}: PropsSchermataTestata) {
  const { bottom } = useSafeAreaInsets();
  const inAlto = useMenuInAlto();
  // La zona che scorre comincia sotto la barra di stato (src/components/zona-sicura); da 900 punti
  // sopra c'è la barra in alto.
  const margineInAlto = useMargineInAlto();
  const fascia = useLarghezza();
  const [altezzaPiede, setAltezzaPiede] = useState(0);
  const larghezza = larghezzaColonna(fascia, tipo);
  // Gli stessi margini delle schede (`ColonnaCliente`): da Home a "In vetrina" il titolo non si sposta.
  const aiLati = fascia === 'larga' ? tema.spazio.xxl : tema.spazio.margineSchermata;
  const margine = Math.max(bottom, tema.spazio.m);

  return (
    <View
      testID={testID}
      style={{
        flex: 1,
        backgroundColor: tema.colori.sfondo,
        paddingTop: inAlto ? 0 : margineInAlto,
      }}
    >
      <ScrollView
        testID={testID && `${testID}-scorre`}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={onScorri ? 100 : undefined}
        onScroll={
          onScorri &&
          (({ nativeEvent: e }) => onScorri(e.contentOffset.y, e.layoutMeasurement.height))
        }
        contentContainerStyle={{
          alignItems: 'center',
          paddingTop: inAlto ? tema.spazio.xl : tema.spazio.xs,
          paddingBottom: (piede ? altezzaPiede + tema.spazio.m : 0) + margine,
          paddingHorizontal: aiLati,
        }}
      >
        <View style={{ width: '100%', maxWidth: larghezza, gap: tema.spazio.traGruppi }}>
          {/* Il titolo sta sotto la testata come nelle altre pagine (`SchermataModulo`), anche quando
              arriva dal contenuto: la sua sagoma, o una pagina che non c'è più. */}
          <View
            style={{
              gap: tema.spazio.m,
              marginBottom: titolo ? 0 : tema.spazio.m - tema.spazio.traGruppi,
            }}
          >
            <View style={{ gap: tema.spazio.s }}>
              <Testata etichetta={etichetta} onIndietro={onIndietro} />
              {sottoLaTestata}
            </View>
            {titolo ? (
              <Intestazione titolo={titolo} livello={livello}>
                {frase}
              </Intestazione>
            ) : null}
          </View>
          {children}
        </View>
      </ScrollView>
      {piede && altezzaPiede > 0 ? (
        // Tra il piede e il bordo, e ai suoi lati, non affiora mezzo contenuto (DESIGN.md, "Zone
        // di sistema"): lo stesso velo della barra del menu.
        <VeloInFondo
          pieno={margine + altezzaPiede / 2}
          sfumato={altezzaPiede / 2 + sfumaturaVelo}
        />
      ) : null}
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
            paddingHorizontal: aiLati,
          }}
        >
          <View style={{ width: '100%', maxWidth: larghezzaColonna(fascia, 'lettura') }}>
            {piede}
          </View>
        </View>
      ) : null}
    </View>
  );
}

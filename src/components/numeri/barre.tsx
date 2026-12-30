// Le barre dei numeri del salone (DESIGN.md, "Barra di confronto"): in orizzontale per barbieri e
// servizi, a colonne per i giorni della settimana e i mesi. Ogni barra ha il suo numero scritto e
// si legge da sola con lo screen reader; la più alta è in oro, ma il colore non dice niente in più.
import { View } from 'react-native';

import { Testo } from '@/components/testo';
import { testoNumero } from '@/lib/gestionale';
import { tema } from '@/theme';
import { useFinestraPiccola, useInColonna, useScalaTesto } from '@/theme/scala-sito';

export type Barra = {
  chiave: string;
  nome: string;
  /** Sotto le colonne. */ breve?: string;
  valore: number;
};

const coloreBarra = (valore: number, massimo: number) =>
  valore === massimo ? tema.colori.oro : tema.colori.testo;
const quota = (valore: number, massimo: number) =>
  massimo > 0 ? (`${(valore / massimo) * 100}%` as const) : ('0%' as const);
/** Quanto è larga una cifra fissa rispetto alla sua altezza, con un po' di margine. */
const larghezzaCifra = 0.62;
const piuAlta = (barre: readonly Barra[]) => Math.max(0, ...barre.map((b) => b.valore));
const daLeggere = (b: Barra) =>
  `${b.nome}, ${b.valore} ${b.valore === 1 ? 'appuntamento' : 'appuntamenti'}`;

export function BarreOrizzontali({ barre, testID }: { barre: readonly Barra[]; testID?: string }) {
  const massimo = piuAlta(barre);
  // Con il testo grande o su un telefono piccolo il nome va sopra la barra: accanto, si spezzava.
  const testoGrande = useInColonna();
  const inColonna = useFinestraPiccola() || testoGrande;
  // I numeri occupano tutti lo stesso posto, quello del più largo: così le barre hanno la stessa scala.
  const larghezzaNumero =
    testoNumero(massimo).length *
    (tema.testo.riga.stile.fontSize ?? 0) *
    larghezzaCifra *
    useScalaTesto();
  return (
    <View testID={testID} style={{ gap: tema.spazio.s }}>
      {barre.map((b) => (
        <View
          key={b.chiave}
          accessible
          accessibilityLabel={daLeggere(b)}
          style={{
            flexDirection: inColonna ? 'column' : 'row',
            alignItems: inColonna ? 'stretch' : 'center',
            gap: inColonna ? tema.spazio.xxs : tema.spazio.s,
          }}
        >
          <Testo stile="secondario" colore="testo" style={inColonna ? undefined : { width: '34%' }}>
            {b.nome}
          </Testo>
          <View
            style={{
              flex: inColonna ? undefined : 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: tema.spazio.s,
            }}
          >
            <View
              style={{
                flex: 1,
                height: tema.misura.barraConfronto,
                borderRadius: tema.raggio.pillola,
                backgroundColor: tema.colori.superficieAlta,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: quota(b.valore, massimo),
                  height: '100%',
                  borderRadius: tema.raggio.pillola,
                  backgroundColor: coloreBarra(b.valore, massimo),
                }}
              />
            </View>
            <Testo
              stile="riga"
              cifreFisse
              style={{ minWidth: Math.max(tema.spazio.xl, larghezzaNumero), textAlign: 'right' }}
            >
              {testoNumero(b.valore)}
            </Testo>
          </View>
        </View>
      ))}
    </View>
  );
}

export function BarreAColonne({ barre, testID }: { barre: readonly Barra[]; testID?: string }) {
  const massimo = piuAlta(barre);
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
      {barre.map((b) => (
        <View
          key={b.chiave}
          accessible
          accessibilityLabel={daLeggere(b)}
          style={{ flex: 1, alignItems: 'center', gap: tema.spazio.xxs }}
        >
          <Testo stile="bloccoDettaglio" colore="testo" cifreFisse>
            {testoNumero(b.valore)}
          </Testo>
          <View
            style={{
              alignSelf: 'stretch',
              height: tema.misura.graficoColonne,
              justifyContent: 'flex-end',
              // eslint-disable-next-line no-restricted-syntax -- l'asse del grafico
              borderBottomWidth: 1,
              borderBottomColor: tema.colori.bordoForte,
            }}
          >
            <View
              style={{
                height: quota(b.valore, massimo),
                borderTopLeftRadius: tema.raggio.blocco,
                borderTopRightRadius: tema.raggio.blocco,
                backgroundColor: coloreBarra(b.valore, massimo),
              }}
            />
          </View>
          <Testo stile="bloccoDettaglio" colore="testoSecondario">
            {b.breve ?? b.nome}
          </Testo>
        </View>
      ))}
    </View>
  );
}

// Una riga della fine giornata: ora, cliente, servizio e barbiere; a destra la scelta venuto o non
// venuto, oppure l'azione su un appuntamento solo ("Correggi", "Segna"). `memo` e callback stabili:
// cambiare una scelta ridisegna una riga, non sessanta.
import { memo } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { larghezzaOre } from '@/components/agenda/riga-ora';
import { Pillola } from '@/components/pillola';
import { Testo } from '@/components/testo';
import type { RigaFineGiornata } from '@/lib/gestionale';
import { formattaOra, partiNelFuso } from '@/lib/salone/fuso';
import { tema, type NomeColore } from '@/theme';
import { useFinestraStrettissima, useInColonna, useScalaTesto } from '@/theme/scala-sito';

import { SceltaPresenza } from './scelta-presenza';

/** Sotto questa larghezza (pieghevole chiuso) accanto ai due cerchi un nome non sta intero. */
const larghezzaPerLaScelta = 340;

export type PropsRigaPresenza = {
  riga: RigaFineGiornata;
  fuso: string;
  venuto: boolean;
  /** Arrivata mentre la schermata era aperta. */
  nuova: boolean;
  /**
   * `scegli`: i due cerchi; `correggi` e `segna`: una pillola che apre la domanda; `leggi`: niente.
   */
  modo: 'scegli' | 'correggi' | 'segna' | 'leggi';
  disattivata: boolean;
  onScegli: (id: string, venuto: boolean) => void;
  onApri: (id: string) => void;
};

function statoRiga(
  r: RigaFineGiornata,
  venuto: boolean,
  aperta: boolean,
): { testo: string; colore: NomeColore } | null {
  if (!venuto && (r.confermato || aperta || r.stato === 'mancato')) {
    return { testo: 'Non venuto', colore: 'pericolo' };
  }
  if (r.cartaPiena) return { testo: 'Carta piena', colore: 'oro' };
  if (r.confermato) return { testo: 'Venuto', colore: 'testoSecondario' };
  return aperta ? null : { testo: 'Da confermare', colore: 'testoSecondario' };
}

export const RigaPresenza = memo(function RigaPresenza({
  riga: r,
  fuso,
  venuto,
  nuova,
  modo,
  disattivata,
  onScegli,
  onApri,
}: PropsRigaPresenza) {
  const p = partiNelFuso(new Date(r.inizio), fuso);
  const ora = formattaOra(p.ore, p.minuti);
  const scala = useScalaTesto();
  const testoGrande = useInColonna();
  // Stretto o a caratteri grandi l'ora va sopra il nome, che così non si spezza a metà parola.
  const oraSopra = useFinestraStrettissima() || testoGrande;
  const inColonna = useWindowDimensions().width < larghezzaPerLaScelta || testoGrande;
  const cliente = r.cliente ?? 'Cliente';
  const stato = statoRiga(r, venuto, modo === 'scegli');
  const dettaglio = `${r.servizio} · ${r.barbiere}`;
  return (
    <View
      testID={`presenza-${r.id}`}
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'stretch' : 'center',
        gap: tema.spazio.s,
        minHeight: tema.misura.areaToccabileMinima,
        paddingVertical: tema.spazio.s,
        borderBottomWidth: 1,
        borderBottomColor: tema.colori.bordo,
      }}
    >
      <View
        accessible
        accessibilityLabel={[ora, cliente, r.servizio, `con ${r.barbiere}`, stato?.testo]
          .concat(nuova ? ['nuovo'] : [])
          .filter(Boolean)
          .join(', ')}
        style={{
          ...(inColonna ? {} : { flex: 1 }),
          flexDirection: oraSopra ? 'column' : 'row',
          gap: oraSopra ? tema.spazio.xxs : tema.spazio.s,
        }}
      >
        <Testo
          stile="riga"
          cifreFisse
          colore="testoSecondario"
          style={{ minWidth: larghezzaOre(scala) }}
        >
          {ora}
        </Testo>
        <View style={{ ...(oraSopra ? {} : { flex: 1 }), minWidth: 0, gap: tema.spazio.xxs }}>
          <Testo stile="riga">{cliente}</Testo>
          <Testo stile="secondario">{dettaglio}</Testo>
          {stato || nuova ? (
            <Testo stile="secondario" colore={stato?.colore ?? 'testoSecondario'}>
              {[stato?.testo, nuova ? 'Nuovo' : null].filter(Boolean).join(' · ')}
            </Testo>
          ) : null}
        </View>
      </View>
      {modo === 'scegli' ? (
        <SceltaPresenza
          nome={`${cliente}, ${ora}`}
          venuto={venuto}
          onCambia={(v) => onScegli(r.id, v)}
          testID={`scelta-${r.id}`}
        />
      ) : modo === 'leggi' ? null : (
        <Pillola
          titolo={modo === 'correggi' ? 'Correggi' : 'Segna'}
          etichetta={`${modo === 'correggi' ? 'Correggi' : 'Segna'}: ${cliente}, ${ora}`}
          disattivata={disattivata}
          onPress={() => onApri(r.id)}
          style={{ alignSelf: inColonna ? 'flex-start' : 'center' }}
          testID={`correggi-${r.id}`}
        />
      )}
    </View>
  );
});

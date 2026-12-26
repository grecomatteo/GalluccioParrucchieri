// La griglia sfalsata di "I nostri lavori": ogni foto ha già il suo posto dalle misure del database
// (`disponiInColonne`), quindi niente salta quando arriva. Si disegnano solo le foto in vista e uno
// schermo prima e dopo: con centinaia di foto un telefono economico ne tiene poche alla volta.
import { memo, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Foto } from '@/components/foto';
import { Targhetta } from '@/components/foto/targhetta';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { descrizioneFoto, disponiInColonne, type Lavoro, type Posto } from '@/lib/salone/lavori';
import { tema, useFinestra } from '@/theme';
import { larghezzaInColonna } from '@/theme/scala-sito';

/** Dove si è arrivati scorrendo e quanto si vede. */
export type Vista = { y: number; altezza: number };

/** Per la sagoma nell'HTML statico del sito, fatto senza finestra: un telefono. */
const larghezzaNelSito = 390;

function usePosti(foto: readonly { larghezza: number; altezza: number }[]) {
  const finestra = useFinestra().larghezza ?? larghezzaNelSito;
  const [misurata, setMisurata] = useState<number | null>(null);
  const [inizio, setInizio] = useState(0);
  // Finché la griglia non è misurata vale la finestra, per non partire da vuoto.
  const larghezza =
    misurata ?? Math.min(finestra - 2 * tema.spazio.margineSchermata, tema.larghezza.contenuto);
  // Con lo zoom al 200% sul telefono una foto per riga: in mezza, il nome del barbiere si spezzava.
  const una = finestra < larghezzaInColonna;
  const colonne =
    larghezza >= tema.larghezza.largaDa ? 4 : larghezza >= tema.larghezza.mediaDa ? 3 : una ? 1 : 2;
  const { posti, altezza } = useMemo(
    () => disponiInColonne(foto, { colonne, larghezza, spazio: tema.spazio.xs }),
    [foto, colonne, larghezza],
  );
  return {
    posti,
    altezza,
    inizio,
    misura: (e: { nativeEvent: { layout: { width: number; y: number } } }) => {
      setMisurata(e.nativeEvent.layout.width);
      setInizio(e.nativeEvent.layout.y);
    },
  };
}

export function GrigliaSfalsata({
  lavori,
  vista,
  fuso,
  onApri,
  onAltezza,
}: {
  lavori: readonly Lavoro[];
  vista: Vista;
  fuso: string | null;
  /** Deve restare la stessa tra un disegno e l'altro, o si ridisegnano tutte le tessere. */
  onApri: (id: string) => void;
  /** Dove finisce la griglia nella pagina: chi la usa sa quando chiedere altre foto. */
  onAltezza?: (fine: number) => void;
}) {
  const { posti, altezza, inizio, misura } = usePosti(lavori);
  const da = vista.y - inizio - vista.altezza;
  const a = vista.y - inizio + 2 * vista.altezza;
  return (
    <View
      testID="griglia-lavori"
      onLayout={(e) => {
        misura(e);
        onAltezza?.(e.nativeEvent.layout.y + e.nativeEvent.layout.height);
      }}
      style={{ width: '100%', height: altezza }}
    >
      {lavori.map((lavoro, n) => {
        const posto = posti[n];
        if (!posto || posto.y > a || posto.y + posto.altezza < da) return null;
        return (
          <TesseraLavoro key={lavoro.id} lavoro={lavoro} fuso={fuso} onApri={onApri} {...posto} />
        );
      })}
    </View>
  );
}

const TesseraLavoro = memo(function TesseraLavoro({
  lavoro,
  fuso,
  onApri,
  x,
  y,
  larghezza,
  altezza,
}: { lavoro: Lavoro; fuso: string | null; onApri: (id: string) => void } & Posto) {
  return (
    <Pressable
      onPress={() => onApri(lavoro.id)}
      accessibilityRole="link"
      accessibilityLabel={descrizioneFoto(lavoro, fuso)}
      testID={`lavoro-${lavoro.id}`}
      style={({ pressed }) => ({
        position: 'absolute',
        left: x,
        top: y,
        width: larghezza,
        height: altezza,
        borderRadius: tema.raggio.controllo,
        overflow: 'hidden',
        opacity: pressed ? tema.opacita.premutoPieno : 1,
      })}
    >
      <Foto percorso={lavoro.foto} larghezza={larghezza} proporzione={larghezza / altezza} />
      {lavoro.barbiere ? (
        <View
          style={{
            position: 'absolute',
            top: tema.spazio.xs,
            left: tema.spazio.xs,
            right: tema.spazio.xs,
            alignItems: 'flex-start',
          }}
        >
          <Targhetta testo={lavoro.barbiere.nome} righe={2} />
        </View>
      ) : null}
    </Pressable>
  );
});

/** Le proporzioni di una griglia qualunque: 3:4, quadrata, 4:5, 3:4… */
const sagome = [3 / 4, 1, 4 / 5, 3 / 4, 1, 3 / 4, 4 / 5, 1].map((p) => ({
  larghezza: p,
  altezza: 1,
}));

export function GrigliaSfalsataSkeleton({ testID }: { testID?: string }) {
  const { posti, altezza, misura } = usePosti(sagome);
  return (
    <GruppoSkeleton etichetta="Caricamento delle foto">
      <View testID={testID} onLayout={misura} style={{ width: '100%', height: altezza }}>
        {posti.map((p, n) => (
          <Skeleton
            key={n}
            larghezza={p.larghezza}
            altezza={p.altezza}
            style={{ position: 'absolute', left: p.x, top: p.y }}
          />
        ))}
      </View>
    </GruppoSkeleton>
  );
}

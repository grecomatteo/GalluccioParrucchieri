// I pezzi in comune ai moduli di una foto (lavoro) e di un prodotto: la foto scelta, a che punto è il
// suo caricamento, le domande e le pillole tra cui scegliere.
import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Foto } from '@/components/foto';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Icona } from '@/components/icona';
import { Pillola } from '@/components/pillola';
import { Sezione } from '@/components/sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import type { StatoInvio } from '@/lib/gestionale';
import { tema } from '@/theme';

/** La foto intera, con le sue proporzioni, senza mai prendere più di mezzo schermo. */
export function Anteprima({
  foto,
  locale,
  preparando,
  invito,
  descrizione,
}: {
  foto: { larghezza: number; altezza: number; uri?: string; foto?: string } | null;
  locale: boolean;
  preparando: boolean;
  /** Che foto serve, finché non c'è. */
  invito: string;
  /** Per lo screen reader: "La foto del lavoro". */
  descrizione: string;
}) {
  const { width, height } = useWindowDimensions();
  const spazio =
    Math.min(width, tema.larghezza.letturaConMargini) - 2 * tema.spazio.margineSchermata;
  const alta = Math.max(tema.misura.avatarGrande * 2, height / 2);
  if (preparando) {
    return (
      <GruppoSkeleton etichetta="Preparazione della foto">
        <View testID="foto-in-preparazione">
          <Skeleton altezza={Math.min(alta, spazio)} raggio="riga" />
        </View>
      </GruppoSkeleton>
    );
  }
  if (!foto) {
    return (
      <View
        testID="foto-da-scegliere"
        style={{
          minHeight: tema.misura.avatarGrande * 2,
          borderRadius: tema.raggio.riga,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: tema.colori.oro,
          alignItems: 'center',
          justifyContent: 'center',
          gap: tema.spazio.s,
          padding: tema.spazio.m,
        }}
      >
        <Icona nome="immagine" colore="oro" misura="tessera" decorativa />
        <Testo colore="testoSecondario" style={{ textAlign: 'center' }}>
          {invito}
        </Testo>
      </View>
    );
  }
  const proporzione = foto.larghezza / foto.altezza;
  const larghezza = Math.min(spazio, alta * proporzione);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={descrizione}>
      <Foto
        percorso={(locale ? foto.uri : foto.foto) ?? ''}
        locale={locale}
        larghezza={larghezza}
        proporzione={proporzione}
        style={{ width: larghezza, alignSelf: 'center', borderRadius: tema.raggio.riga }}
        testID="anteprima-foto"
      />
    </View>
  );
}

/** Che cosa fa la foto mentre si compila il resto. Il fallimento non blocca: si riprova pubblicando. */
export function TestoInvio({ stato }: { stato: StatoInvio }) {
  const testo =
    stato === 'in_corso'
      ? 'La foto sta salendo: intanto scegli il resto.'
      : stato === 'arrivata'
        ? 'Foto pronta.'
        : stato === 'fallito'
          ? 'La foto non è partita: riproviamo quando salvi.'
          : null;
  if (!testo) return null;
  return (
    <Testo stile="secondario" accessibilityLiveRegion="polite" testID="stato-foto">
      {testo}
    </Testo>
  );
}

export function Domanda({
  titolo,
  errore,
  children,
}: {
  titolo: string;
  errore: string | undefined;
  children: ReactNode;
}) {
  return (
    <Sezione misura="gruppo" titolo={titolo}>
      {children}
      {errore ? <AvvisoInLinea tipo="errore">{errore}</AvvisoInLinea> : null}
    </Sezione>
  );
}

export function Pillole<Id extends string | null>({
  nome,
  voci,
  scelta,
  onScegli,
}: {
  nome: string;
  voci: readonly { id: Id; nome: string }[];
  scelta: string | null;
  onScegli: (id: Id) => void;
}) {
  return (
    <GruppoScelte
      nome={nome}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}
    >
      {voci.map((v) => (
        <Pillola
          key={v.id ?? 'nessuna'}
          titolo={v.nome}
          selezionata={v.id === scelta}
          onPress={() => onScegli(v.id)}
          testID={`scelta-${v.id ?? 'nessuna'}`}
        />
      ))}
    </GruppoScelte>
  );
}

// La testa di una pagina che parla di una persona (profilo, account, scheda del cliente, dettaglio in
// agenda): avatar e accanto nome e righe sotto. Con il testo grande l'avatar va sopra: accanto, il
// nome resterebbe in una colonna così stretta da spezzare le parole.
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, AvatarSkeleton, ingombroAvatar } from '@/components/avatar';
import { GruppoSkeleton, Skeleton, SkeletonTitolo } from '@/components/skeleton';
import { Etichetta, Titolo } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

export type PropsIntestazionePersona = {
  nome: string;
  /** La scritta piccola sopra il nome ("Cliente dal 2026"). */
  sopra?: string | null;
  /** Le righe sotto il nome: email, ruolo, da quanto è cliente. */
  children?: ReactNode;
  /** L'avatar con l'anello oro: è la persona che sta usando l'app. */
  io?: boolean;
  /** Punti della finestra occupati da un'altra colonna (l'elenco dei clienti). */
  fuori?: number;
};

export function IntestazionePersona({
  nome,
  sopra,
  children,
  io = false,
  fuori = 0,
}: PropsIntestazionePersona) {
  const inColonna = useInColonna();
  const accanto = inColonna ? 0 : ingombroAvatar() + tema.spazio.m;
  return (
    <View
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: tema.spazio.m,
      }}
    >
      <Avatar nome={nome} selezionato={io} decorativo />
      <View
        style={{
          ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }),
          minWidth: 0,
          gap: tema.spazio.xxs,
        }}
      >
        {sopra ? <Etichetta>{sopra}</Etichetta> : null}
        <Titolo livello="m" accanto={fuori + accanto}>
          {nome}
        </Titolo>
        {children}
      </View>
    </View>
  );
}

/** La sagoma, con lo stesso avatar accanto (o sopra, con il testo grande). */
export function IntestazionePersonaSkeleton({ etichetta }: { etichetta: string }) {
  const inColonna = useInColonna();
  return (
    <GruppoSkeleton
      etichetta={etichetta}
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: tema.spazio.m,
      }}
    >
      <AvatarSkeleton />
      <View
        style={{
          ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }),
          gap: tema.spazio.xs,
        }}
      >
        <SkeletonTitolo larghezza="70%" />
        <Skeleton larghezza="50%" altezza={tema.spazio.m} />
      </View>
    </GruppoSkeleton>
  );
}

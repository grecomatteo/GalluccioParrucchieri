// I barbieri attivi, in ordine. Sul telefono una fila di avatar che scorre di lato; da tablet in
// su una griglia di foto a 4 colonne: i barbieri sono pochi e una fila incompleta si legge male.
import { Image } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, ScrollView, View } from 'react-native';

import { Avatar, AvatarSkeleton, iniziali } from '@/components/avatar';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { urlFoto, type Barbiere } from '@/lib/salone';
import { tema, useLarghezza } from '@/theme';

/** Colonne della griglia per fascia; sul telefono non c'è griglia ma la fila di avatar. */
export const colonneBarbieri = { media: 4, larga: 4 } as const;

function pixel(punti: number): number {
  return Math.round(punti * PixelRatio.get());
}

export function Barbieri({ barbieri }: { barbieri: readonly Barbiere[] }) {
  const fascia = useLarghezza();
  if (fascia === 'compatta') return <FilaAvatar barbieri={barbieri} />;
  return <GrigliaFoto barbieri={barbieri} colonne={colonneBarbieri[fascia]} />;
}

function FilaAvatar({ barbieri }: { barbieri: readonly Barbiere[] }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: tema.spazio.m }}
      testID="barbieri"
    >
      {barbieri.map((b) => (
        <View
          key={b.id}
          accessible
          accessibilityLabel={b.specialita ? `${b.nome}, ${b.specialita}` : b.nome}
          style={{ alignItems: 'center', gap: tema.spazio.xxs, minWidth: tema.misura.avatar }}
        >
          <Avatar
            nome={b.nome}
            foto={urlFoto(b.fotoPercorso, pixel(tema.misura.avatar))}
            decorativo
          />
          <Testo stile="riga" numberOfLines={1}>
            {b.nome}
          </Testo>
          {b.specialita ? (
            <Testo stile="secondario" numberOfLines={1}>
              {b.specialita}
            </Testo>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

function GrigliaFoto({ barbieri, colonne }: { barbieri: readonly Barbiere[]; colonne: number }) {
  const [larghezza, setLarghezza] = useState(0);
  const spazio = tema.spazio.xl;
  const lato = larghezza > 0 ? (larghezza - spazio * (colonne - 1)) / colonne : 0;
  return (
    <View
      testID="barbieri"
      onLayout={(e) => setLarghezza(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spazio }}
    >
      {lato > 0 ? barbieri.map((b) => <FotoBarbiere key={b.id} barbiere={b} lato={lato} />) : null}
    </View>
  );
}

function FotoBarbiere({ barbiere, lato }: { barbiere: Barbiere; lato: number }) {
  const [rotta, setRotta] = useState(false);
  const foto = rotta ? null : urlFoto(barbiere.fotoPercorso, pixel(lato));
  return (
    <View
      accessible
      accessibilityLabel={
        barbiere.specialita ? `${barbiere.nome}, ${barbiere.specialita}` : barbiere.nome
      }
      style={{ width: lato, gap: tema.spazio.xs }}
    >
      <View
        style={{
          width: lato,
          height: lato,
          borderRadius: tema.raggio.card,
          backgroundColor: tema.colori.superficie,
          borderWidth: 1,
          borderColor: tema.colori.bordo,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {foto ? (
          <Image
            source={{ uri: foto }}
            style={{ width: lato, height: lato }}
            contentFit="cover"
            transition={tema.movimento.rapido}
            onError={() => setRotta(true)}
            accessible={false}
          />
        ) : (
          <Testo stile="titoloL" colore="testoTenue">
            {iniziali(barbiere.nome)}
          </Testo>
        )}
      </View>
      <View style={{ gap: tema.spazio.xxs }}>
        <Testo stile="riga" numberOfLines={1}>
          {barbiere.nome}
        </Testo>
        {barbiere.specialita ? (
          <Testo stile="secondario" numberOfLines={1}>
            {barbiere.specialita}
          </Testo>
        ) : null}
      </View>
    </View>
  );
}

export function BarbieriSkeleton() {
  const fascia = useLarghezza();
  return (
    <GruppoSkeleton etichetta="Caricamento dei barbieri">
      <View
        style={{
          flexDirection: 'row',
          gap: fascia === 'compatta' ? tema.spazio.m : tema.spazio.xl,
          // Come l'elenco vero, che su uno schermo stretto scorre di lato: le sagome non escono.
          overflow: 'hidden',
        }}
      >
        {[0, 1, 2, 3].map((i) =>
          fascia === 'compatta' ? (
            <View key={i} style={{ alignItems: 'center', gap: tema.spazio.xs }}>
              <AvatarSkeleton />
              <Skeleton larghezza={tema.misura.avatar} altezza={tema.spazio.m} />
            </View>
          ) : (
            <View key={i} style={{ flex: 1, gap: tema.spazio.xs }}>
              <View style={{ aspectRatio: 1 }}>
                <Skeleton altezza="100%" raggio="card" />
              </View>
              <Skeleton larghezza="50%" altezza={tema.spazio.m} />
            </View>
          ),
        )}
      </View>
    </GruppoSkeleton>
  );
}

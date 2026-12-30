// I barbieri attivi, tutti in vista senza scorrere di lato (Matteo, 24/12/2026). Sul telefono una
// riga di quattro avatar; da tablet in su una griglia di foto a 4 colonne. Se un giorno fossero più
// di quattro, la Home ne mostra quattro a caso: tutti gli altri si scelgono in Prenota.
import { Image } from 'expo-image';
import { useState } from 'react';
import { PixelRatio, View } from 'react-native';

import { Avatar, AvatarSkeleton, ingombroAvatar, iniziali } from '@/components/avatar';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { urlFoto, type Barbiere } from '@/lib/salone';
import { tema, useFinestra, useLarghezza } from '@/theme';
import { useInColonna, useScalaTesto } from '@/theme/scala-sito';

/** Quanti barbieri mostra la Home: stanno tutti in una riga. */
export const barbieriInHome = 4;

// Il numero estratto per ogni barbiere: resta lo stesso finché l'app è aperta, così una rilettura
// dei dati non cambia i volti sotto gli occhi.
const estratti = new Map<string, number>();

function estratto(id: string): number {
  const gia = estratti.get(id);
  if (gia !== undefined) return gia;
  const nuovo = Math.random();
  estratti.set(id, nuovo);
  return nuovo;
}

/** I barbieri della Home: tutti, o quattro a caso se sono di più; sempre nell'ordine del salone. */
export function scegliBarbieri(barbieri: readonly Barbiere[]): readonly Barbiere[] {
  if (barbieri.length <= barbieriInHome) return barbieri;
  const scelti = new Set(
    [...barbieri]
      .sort((a, b) => estratto(a.id) - estratto(b.id))
      .slice(0, barbieriInHome)
      .map((b) => b.id),
  );
  return barbieri.filter((b) => scelti.has(b.id));
}

/** Colonne della griglia per fascia; sul telefono c'è la fila di avatar. */
export const colonneBarbieri = { media: 4, larga: 4 } as const;

function pixel(punti: number): number {
  return Math.round(punti * PixelRatio.get());
}

export function Barbieri({ barbieri }: { barbieri: readonly Barbiere[] }) {
  const fascia = useLarghezza();
  const scelti = scegliBarbieri(barbieri);
  if (fascia === 'compatta') return <FilaAvatar barbieri={scelti} />;
  return <GrigliaFoto barbieri={scelti} colonne={colonneBarbieri[fascia]} />;
}

/**
 * Quante colonne sul telefono: tutti in una riga; due, o una, quando il testo è ingrandito, lo
 * schermo è strettissimo o un nome lungo ("Massimiliano") si spezzerebbe a metà.
 */
export function colonneTelefono(
  nomi: readonly string[],
  larghezza: number | null,
  { grande = false, scala = 1 } = {},
): number {
  // Sul sito, finché la finestra non si conosce, una riga come nell'HTML statico.
  if (larghezza === null) return barbieriInHome;
  const parola = parolaPiuLunga(nomi, tema.testo.nomeInFila.stile.fontSize, scala);
  if (!grande && parola <= colonna(larghezza, barbieriInHome)) return barbieriInHome;
  return parola <= colonna(larghezza, 2) ? 2 : 1;
}

/** Larghezza media di una lettera di Barlow nel peso dei nomi, in frazioni della misura. */
const larghezzaLettera = 0.53;
/** Con le lettere larghe ("Emanuele"): nella griglia, dove due colonne costano poco. */
const larghezzaLetteraLarga = 0.6;

/** Quanto è larga, più o meno, la parola più lunga dei nomi: sotto, si spezzerebbe a metà. */
function parolaPiuLunga(
  nomi: readonly string[],
  misura: number | undefined,
  scala: number,
  lettera = larghezzaLettera,
) {
  const lettere = Math.max(0, ...nomi.flatMap((n) => n.split(/\s+/)).map((p) => p.length));
  return lettere * lettera * (misura ?? 0) * scala;
}

/**
 * Quante colonne ha la griglia di foto (da tablet in su) larga `larghezza`: due invece di quattro
 * quando il testo ingrandito spezzerebbe un nome (0.5.0-P4).
 */
export function colonneGriglia(
  nomi: readonly string[],
  larghezza: number,
  colonne: number,
  scala = 1,
): number {
  const parola = parolaPiuLunga(nomi, tema.testo.riga.stile.fontSize, scala, larghezzaLetteraLarga);
  return parola <= latoGriglia(larghezza, colonne) ? colonne : Math.min(2, colonne);
}

function latoGriglia(larghezza: number, colonne: number): number {
  return (larghezza - tema.spazio.xl * (colonne - 1)) / colonne;
}

function colonna(larghezza: number, colonne: number): number {
  const riga = larghezza - 2 * tema.spazio.margineSchermata;
  return (riga - tema.spazio.xs * (colonne - 1)) / colonne;
}

/** La disposizione sul telefono, uguale per i barbieri e per le loro sagome. */
function useFila(nomi: readonly string[]) {
  const { larghezza } = useFinestra();
  const colonne = colonneTelefono(nomi, larghezza, {
    grande: useInColonna(),
    scala: useScalaTesto(),
  });
  const anello = ingombroAvatar(0);
  const misura =
    larghezza === null
      ? tema.misura.avatarInFila
      : Math.min(tema.misura.avatarInFila, Math.floor(colonna(larghezza, colonne) - anello));
  return { colonne, misura };
}

function inRighe<T>(voci: readonly T[], colonne: number): T[][] {
  const righe: T[][] = [];
  for (let i = 0; i < voci.length; i += colonne) righe.push(voci.slice(i, i + colonne));
  return righe;
}

const stileRiga = { flexDirection: 'row', gap: tema.spazio.xs } as const;
const stileVoce = { flex: 1, minWidth: 0, alignItems: 'center', gap: tema.spazio.xxs } as const;

function FilaAvatar({ barbieri }: { barbieri: readonly Barbiere[] }) {
  const { colonne, misura } = useFila(barbieri.map((b) => b.nome));
  return (
    <View style={{ gap: tema.spazio.m }} testID="barbieri">
      {inRighe(barbieri, colonne).map((riga) => (
        <View key={riga[0]?.id} style={stileRiga}>
          {riga.map((b) => (
            <View key={b.id} accessible accessibilityLabel={b.nome} style={stileVoce}>
              <Avatar
                nome={b.nome}
                foto={urlFoto(b.fotoPercorso, pixel(tema.misura.avatarInFila))}
                misura={misura}
                decorativo
              />
              <Testo stile="nomeInFila" style={{ textAlign: 'center' }}>
                {b.nome}
              </Testo>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Un nome di lunghezza comune: finché i nomi veri non ci sono, dice quante sagome stanno in fila. */
const nomeInAttesa = 'x'.repeat(8);

function FilaSkeleton() {
  const { colonne, misura } = useFila([nomeInAttesa]);
  return (
    <View style={{ gap: tema.spazio.m }} testID="barbieri-sagome">
      {inRighe([0, 1, 2, 3], colonne).map((riga) => (
        <View key={riga[0]} style={stileRiga}>
          {riga.map((i) => (
            <View key={i} style={stileVoce}>
              <AvatarSkeleton misura={misura} />
              <Skeleton larghezza="80%" altezza={tema.spazio.m} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function GrigliaFoto({ barbieri, colonne }: { barbieri: readonly Barbiere[]; colonne: number }) {
  const [larghezza, setLarghezza] = useState(0);
  const nomi = barbieri.map((b) => b.nome);
  const inRiga = colonneGriglia(nomi, larghezza, colonne, useScalaTesto());
  // Per difetto: un decimo di punto in più manderebbe l'ultima foto a capo.
  const lato = larghezza > 0 ? Math.floor(latoGriglia(larghezza, inRiga)) : 0;
  return (
    <View
      testID="barbieri"
      onLayout={(e) => setLarghezza(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xl }}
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
      accessibilityLabel={barbiere.nome}
      style={{ width: lato, gap: tema.spazio.xs }}
    >
      {/* Il nome lo dice il riquadro: foto e iniziali non si leggono una seconda volta. */}
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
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
      {/* Mai tagliato: due barbieri con lo stesso nome si distinguono dall'iniziale in fondo. */}
      <Testo stile="riga">{barbiere.nome}</Testo>
    </View>
  );
}

export function BarbieriSkeleton() {
  const fascia = useLarghezza();
  return (
    <GruppoSkeleton etichetta="Caricamento dei barbieri">
      {fascia === 'compatta' ? (
        <FilaSkeleton />
      ) : (
        <View style={{ flexDirection: 'row', gap: tema.spazio.xl }}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ flex: 1, gap: tema.spazio.xs }}>
              <View style={{ aspectRatio: 1 }}>
                <Skeleton altezza="100%" raggio="card" />
              </View>
              <Skeleton larghezza="50%" altezza={tema.spazio.m} />
            </View>
          ))}
        </View>
      )}
    </GruppoSkeleton>
  );
}

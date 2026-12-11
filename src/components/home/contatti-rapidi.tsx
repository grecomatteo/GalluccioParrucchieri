// Contatti rapidi: WhatsApp, telefono, mappa, Instagram. Solo le tessere dei contatti che ci sono.
import { Platform, View } from 'react-native';

import { Skeleton } from '@/components/skeleton';
import { TesseraIcona } from '@/components/tessera';
import { collegamentiContatti, type Contatti } from '@/lib/salone';
import { tema } from '@/theme';

import { apriCollegamento } from './apri';

export function ContattiRapidi({ contatti }: { contatti: Contatti }) {
  const c = collegamentiContatti(contatti, Platform.OS);
  const tessere = [
    c.whatsapp && {
      chiave: 'whatsapp',
      marchio: 'whatsapp' as const,
      etichetta: 'Scrivi al salone su WhatsApp',
      url: c.whatsapp,
    },
    c.telefono && {
      chiave: 'telefono',
      icona: 'telefono' as const,
      etichetta: 'Chiama il salone',
      url: c.telefono,
    },
    c.mappa && {
      chiave: 'mappa',
      icona: 'mappa' as const,
      etichetta: 'Apri il salone nelle mappe',
      url: c.mappa,
    },
    c.instagram && {
      chiave: 'instagram',
      marchio: 'instagram' as const,
      etichetta: 'Apri il profilo Instagram del salone',
      url: c.instagram,
    },
  ].filter((t) => !!t);
  if (tessere.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', gap: tema.spazio.s }} testID="contatti-rapidi">
      {tessere.map((t) => {
        const comune = {
          etichetta: t.etichetta,
          onPress: () => apriCollegamento(t.url),
          // Su uno schermo stretto le quattro tessere si stringono fino all'area toccabile minima,
          // invece di uscire dallo schermo.
          style: { flex: 1, minWidth: tema.misura.areaToccabileMinima },
          testID: `contatto-${t.chiave}`,
        };
        return 'marchio' in t && t.marchio ? (
          <TesseraIcona key={t.chiave} marchio={t.marchio} {...comune} />
        ) : 'icona' in t && t.icona ? (
          <TesseraIcona key={t.chiave} icona={t.icona} {...comune} />
        ) : null;
      })}
    </View>
  );
}

export function ContattiRapidiSkeleton() {
  return (
    <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton
          key={i}
          altezza={tema.misura.tesseraIcona}
          raggio="riga"
          style={{ flex: 1, minWidth: tema.misura.areaToccabileMinima }}
        />
      ))}
    </View>
  );
}

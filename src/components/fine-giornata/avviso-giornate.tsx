// "Mercoledì 9: 2 da confermare": l'avviso in cima all'agenda e la card "Fine giornata" della barra
// laterale. Leggono da soli i giorni da confermare: il loro orologio non ridisegna l'agenda.
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Icona } from '@/components/icona';
import { Pillola } from '@/components/pillola';
import { Testo } from '@/components/testo';
import { useAvvisoGiornate } from '@/lib/gestionale';
import { giornoDallaRotta } from '@/lib/gestionale/giorni';
import { useSalone } from '@/lib/salone';
import { tema } from '@/theme';
import { useInColonna, useInColonnaAlMassimo } from '@/theme/scala-sito';

function apri(giorno?: string) {
  router.navigate({ pathname: '/agenda/fine-giornata', params: giorno ? { giorno } : {} });
}

/** `scelto` è il giorno scelto nella striscia, `null` se si guarda l'agenda senza averlo scelto. */
export function AvvisoGiornate({ attiva, scelto }: { attiva: boolean; scelto: string | null }) {
  const avviso = useAvvisoGiornate(useSalone().data?.fuso, attiva, scelto);
  const inColonna = useInColonna();
  // Lì "confermare" occupa tutta la riga: accanto all'icona si spezzava.
  const senzaIcona = useInColonnaAlMassimo();
  if (!avviso) return null;
  return (
    <View
      testID="avviso-giornate"
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'stretch' : 'center',
        gap: tema.spazio.s,
        padding: tema.spazio.s,
        paddingLeft: tema.spazio.m,
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: tema.colori.oro,
        backgroundColor: tema.colori.superficie,
        // Come l'elenco: su schermo largo testo e pulsante restano vicini.
        maxWidth: tema.larghezza.colonnaMedia,
      }}
    >
      <View
        style={{
          ...(inColonna ? {} : { flex: 1 }),
          flexDirection: 'row',
          alignItems: 'center',
          gap: tema.spazio.s,
        }}
      >
        {senzaIcona ? null : <Icona nome="orario" colore="oro" decorativa />}
        <View accessible style={{ flex: 1, gap: tema.spazio.xxs }}>
          <Testo stile="riga">{avviso.testo}</Testo>
          {avviso.scadenza ? <Testo stile="secondario">{avviso.scadenza}</Testo> : null}
        </View>
      </View>
      <Pillola titolo="Apri" etichetta={avviso.apri} onPress={() => apri(avviso.giorno)} />
    </View>
  );
}

/**
 * In fondo alla barra laterale, sempre: da qui si torna anche su un giorno già confermato. Con
 * l'agenda aperta segue il giorno scelto, come l'avviso; dalle altre pagine si parte dal più vecchio.
 */
export function CardFineGiornata() {
  const { giorno } = useGlobalSearchParams<{ giorno?: string }>();
  const scelto = usePathname() === '/agenda' ? giornoDallaRotta(giorno) : null;
  const avviso = useAvvisoGiornate(useSalone().data?.fuso, true, scelto);
  const testo = avviso?.testo ?? 'Niente da confermare adesso.';
  return (
    <Pressable
      testID="card-fine-giornata"
      onPress={() => apri(avviso?.giorno)}
      accessibilityRole="button"
      accessibilityLabel={['Fine giornata', testo, avviso?.scadenza].filter(Boolean).join('. ')}
      style={({ pressed }) => ({
        gap: tema.spazio.xxs,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: avviso ? tema.colori.oro : tema.colori.bordo,
        backgroundColor: pressed ? tema.colori.superficie : 'transparent',
      })}
    >
      <Testo stile="riga">Fine giornata</Testo>
      <Testo stile="secondario">{testo}</Testo>
      {avviso?.scadenza ? <Testo stile="secondario">{avviso.scadenza}</Testo> : null}
    </Pressable>
  );
}

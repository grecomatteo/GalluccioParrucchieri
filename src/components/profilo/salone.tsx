// "Il salone" nel profilo: indirizzo, telefono, WhatsApp, Instagram e orari, dallo stesso dato
// della Home (src/lib/salone/, stessa cache). Ogni riga c'è solo se il dato c'è.
import { Platform, View } from 'react-native';

import { apriCollegamento } from '@/components/home/apri';
import { Orari } from '@/components/home/dove-siamo';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import {
  collegamentiContatti,
  indirizzoCompleto,
  telefonoLeggibile,
  type DatiSalone,
} from '@/lib/salone';
import { tema } from '@/theme';

export function SaloneNelProfilo({ salone }: { salone: DatiSalone }) {
  const c = salone.contatti;
  const collegamenti = collegamentiContatti(c, Platform.OS);
  const indirizzo = indirizzoCompleto(c);
  const righe = [
    indirizzo && collegamenti.mappa
      ? {
          titolo: 'Indirizzo',
          sottotitolo: indirizzo,
          icona: 'mappa' as const,
          url: collegamenti.mappa,
        }
      : null,
    c.telefono && collegamenti.telefono
      ? {
          titolo: 'Telefono',
          sottotitolo: telefonoLeggibile(c.telefono),
          icona: 'telefono' as const,
          url: collegamenti.telefono,
        }
      : null,
    c.whatsapp && collegamenti.whatsapp
      ? {
          titolo: 'WhatsApp',
          sottotitolo: 'Scrivi al salone',
          marchio: 'whatsapp' as const,
          url: collegamenti.whatsapp,
        }
      : null,
    c.instagram && collegamenti.instagram
      ? {
          titolo: 'Instagram',
          sottotitolo: `@${c.instagram}`,
          marchio: 'instagram' as const,
          url: collegamenti.instagram,
        }
      : null,
  ].filter((r) => r !== null);
  return (
    <View style={{ gap: tema.spazio.m }} testID="salone-profilo">
      {righe.length > 0 ? (
        <GruppoRighe>
          {righe.map((r, i) => (
            <RigaDiElenco
              key={r.titolo}
              titolo={r.titolo}
              sottotitolo={r.sottotitolo}
              icona={'icona' in r ? r.icona : undefined}
              iconaPiena
              marchio={'marchio' in r ? r.marchio : undefined}
              onPress={() => apriCollegamento(r.url)}
              separatore={i < righe.length - 1}
            />
          ))}
        </GruppoRighe>
      ) : null}
      <Orari salone={salone} />
    </View>
  );
}

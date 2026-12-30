// "Come lo vede il cliente": l'avviso com'è sul telefono, con un nome di prova al posto di [nome].
// Cambia mentre si scrive. Il pulsante è solo disegnato: qui non porta da nessuna parte.
import { View } from 'react-native';

import { Icona } from '@/components/icona';
import { Sezione } from '@/components/sezione';
import { Testo } from '@/components/testo';
import { conNome, type AvvisoPronto, type AzioneAvviso } from '@/lib/gestionale';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

const nomeDiProva = 'Marco';

export const nomeAzione: Record<AzioneAvviso, string> = {
  prenota: 'Prenota',
  vetrina: 'Guarda la vetrina',
};

type Props = {
  avviso: Pick<AvvisoPronto, 'titolo' | 'testo' | 'azione' | 'scontoPercento' | 'scontoGiorni'>;
};

export function AnteprimaAvviso({ avviso }: Props) {
  const inColonna = useInColonna();
  const titolo = conNome(avviso.titolo, nomeDiProva) || 'Titolo';
  const testo = conNome(avviso.testo, nomeDiProva) || 'Testo';
  const sconto =
    avviso.scontoPercento === null
      ? null
      : `${avviso.scontoPercento}% di sconto sul prossimo taglio, per ${avviso.scontoGiorni} giorni`;
  const azione = avviso.azione ? nomeAzione[avviso.azione] : null;
  return (
    <Sezione misura="gruppo" titolo="Come lo vede il cliente">
      <View
        testID="anteprima-avviso"
        accessible
        accessibilityLabel={[titolo, testo, sconto, azione && `Pulsante ${azione}`]
          .filter(Boolean)
          .join('. ')}
        // eslint-disable-next-line no-restricted-syntax -- imita la notifica del telefono
        style={{
          flexDirection: inColonna ? 'column' : 'row',
          gap: tema.spazio.s,
          padding: tema.spazio.m,
          borderRadius: tema.raggio.card,
          backgroundColor: tema.colori.superficieAlta,
        }}
      >
        <View
          style={{
            width: tema.misura.avatarPiccolo,
            height: tema.misura.avatarPiccolo,
            borderRadius: tema.raggio.blocco,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tema.colori.sfondo,
          }}
        >
          <Icona nome="forbici" colore="oro" decorativa />
        </View>
        <View style={{ ...(inColonna ? {} : { flex: 1 }), gap: tema.spazio.xxs }}>
          <Testo stile="riga">{titolo}</Testo>
          <Testo stile="secondario">{testo}</Testo>
          {sconto ? <Testo stile="secondario" colore="oro">{`${sconto}.`}</Testo> : null}
          {azione ? (
            <View
              style={{
                alignSelf: 'flex-start',
                maxWidth: '100%',
                marginTop: tema.spazio.xs,
                paddingHorizontal: tema.spazio.s,
                paddingVertical: tema.spazio.xs,
                borderRadius: tema.raggio.controllo,
                borderWidth: 1,
                borderColor: tema.colori.bordoForte,
              }}
            >
              <Testo stile="pulsante">{azione}</Testo>
            </View>
          ) : null}
        </View>
      </View>
    </Sezione>
  );
}

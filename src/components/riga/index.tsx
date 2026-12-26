// Riga di elenco: nome, una riga sotto, a destra un numero o la freccia. Clienti, storico, impostazioni.
import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona, type NomeIcona } from '@/components/icona';
import { Marchio } from '@/components/marchio';
import { Testo } from '@/components/testo';
import { tema } from '@/theme';
import { useInColonna, useInColonnaAlMassimo } from '@/theme/scala-sito';

export type PropsRiga = {
  titolo: string;
  sottotitolo?: string;
  /** Numero o breve valore a destra, a cifre fisse (orario, conteggio). */
  valore?: string;
  /** Icona a sinistra, decorativa: il nome lo dicono titolo e sottotitolo. */
  icona?: NomeIcona;
  /** Marchio al posto dell'icona (WhatsApp, Instagram): i testi restano in colonna. */
  marchio?: 'whatsapp' | 'instagram';
  /** Icona grande e piena come un marchio, per le righe di un elenco che ne ha (i contatti). */
  iconaPiena?: boolean;
  /** Riga di pericolo (per esempio "Elimina account"): titolo e icona in rosso. */
  pericolo?: boolean;
  /** Se c'è, la riga si tocca e mostra la freccia. */
  onPress?: () => void;
  /** `false` per un'azione che non apre un'altra pagina ("Esci", "Scarica i miei dati"). */
  freccia?: boolean;
  /** Azione in corso: la riga non si tocca e lo screen reader la dice occupata. */
  inCorso?: boolean;
  /** Separatore sotto la riga; l'ultima di un elenco non lo ha. */
  separatore?: boolean;
  /** Nome per lo screen reader se quello composto da titolo, sottotitolo e valore non basta. */
  etichetta?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Il marchio è più grande delle icone: sporge uguale da ogni lato, così i testi restano in colonna. */
const sporgenzaMarchio = (tema.misura.icona - tema.misura.iconaTessera) / 2;

export function RigaDiElenco({
  titolo,
  sottotitolo,
  valore,
  icona,
  marchio,
  iconaPiena = false,
  pericolo = false,
  onPress,
  freccia = true,
  inCorso = false,
  separatore = true,
  etichetta,
  style,
  testID,
}: PropsRiga) {
  // Con lo zoom al 200% icona e testo vanno uno sotto l'altro: accanto, le parole si spezzavano.
  // Con il testo grande succede anche accanto a un valore di parole ("Non venuto").
  // Con il testo oltre il 200% basta l'icona o la freccia a spezzare "Informativa".
  const alMassimo = useInColonnaAlMassimo();
  const testoGrande = useInColonna();
  const inColonna = alMassimo || (testoGrande && valore !== undefined);
  const nome = etichetta ?? [titolo, sottotitolo, valore].filter(Boolean).join(', ');
  const contenuto = (
    <>
      {icona && iconaPiena ? (
        <View style={{ margin: sporgenzaMarchio }}>
          <Icona nome={icona} misura="tessera" peso="fill" decorativa />
        </View>
      ) : icona ? (
        <Icona nome={icona} colore={pericolo ? 'pericolo' : 'testoSecondario'} decorativa />
      ) : marchio ? (
        <View style={{ margin: sporgenzaMarchio }}>
          <Marchio nome={marchio} />
        </View>
      ) : null}
      <View
        style={{ ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }), gap: tema.spazio.xxs }}
      >
        <Testo stile="riga" colore={pericolo ? 'pericolo' : undefined}>
          {titolo}
        </Testo>
        {sottotitolo ? <Testo stile="secondario">{sottotitolo}</Testo> : null}
      </View>
      {valore ? (
        <Testo stile="riga" cifreFisse>
          {valore}
        </Testo>
      ) : null}
      {onPress && freccia && !inColonna ? (
        <Icona nome="avanti" colore="testoSecondario" decorativa />
      ) : null}
    </>
  );
  const stileRiga = {
    flexDirection: inColonna ? ('column' as const) : ('row' as const),
    alignItems: inColonna ? ('flex-start' as const) : ('center' as const),
    gap: tema.spazio.s,
    minHeight: tema.misura.areaToccabileMinima,
    paddingVertical: tema.spazio.s,
    borderBottomWidth: separatore ? 1 : 0,
    borderBottomColor: tema.colori.bordo,
  };

  if (!onPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={nome} style={[stileRiga, style]}>
        {contenuto}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inCorso}
      accessibilityRole="button"
      accessibilityLabel={nome}
      aria-busy={inCorso}
      aria-disabled={inCorso}
      style={({ pressed }) => [
        stileRiga,
        (pressed || inCorso) && { opacity: tema.opacita.premuto },
        style,
      ]}
    >
      {contenuto}
    </Pressable>
  );
}

/**
 * Righe di elenco raccolte in una card `superficie` (Salone, schermata 35): un gruppo per
 * argomento, separati dallo spazio tra gruppi. L'ultima riga va senza separatore.
 */
export function GruppoRighe({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: tema.colori.superficie,
        borderRadius: tema.raggio.card,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        paddingHorizontal: tema.spazio.m,
        paddingVertical: tema.spazio.xxs,
      }}
    >
      {children}
    </View>
  );
}

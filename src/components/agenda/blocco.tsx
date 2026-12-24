// Blocco dell'agenda: un appuntamento nella griglia del giorno. La schermata lo posiziona e gli dà
// l'altezza (minuti × quarto); qui si sceglie il colore dallo stato e quante righe ci stanno.
// Alto abbastanza per due righe: nome, poi "9:30 · Taglio". Più basso: tutto su una riga.
import { memo } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { spazioSuSito } from '@/components/accessibilita';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import { tema, type NomeColore } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

/** Come appare un appuntamento rispetto ad adesso. Gli annullati non arrivano nell'agenda. */
export type StatoBlocco = 'futuro' | 'inCorso' | 'passato' | 'nonVenuto';

type Aspetto = { fondo: NomeColore; nome: NomeColore; dettaglio: NomeColore };

export const aspettoBlocco: Record<StatoBlocco, Aspetto> = {
  futuro: { fondo: 'superficieAlta', nome: 'testo', dettaglio: 'testoSecondario' },
  inCorso: { fondo: 'oro', nome: 'suOro', dettaglio: 'suOroSecondario' },
  passato: { fondo: 'superficie', nome: 'testoSecondario', dettaglio: 'testoTenue' },
  nonVenuto: { fondo: 'pericoloSfondo', nome: 'pericolo', dettaglio: 'pericolo' },
};

const interlinea = tema.testo.blocco.stile.lineHeight ?? 0;

/** Altezza da cui un blocco scrive due righe: due interlinee più il margine sopra e sotto. */
export function altezzaDueRighe(scalaTesto: number): number {
  return 2 * interlinea * scalaTesto + 2 * tema.spazio.xxs;
}

export type PropsBloccoAgenda = {
  cliente: string;
  /** Ora d'inizio, "9:30". */
  orario: string;
  servizio: string;
  stato: StatoBlocco;
  /** Altezza in punti, già scalata con il testo di sistema. */
  altezza: number;
  /** Appuntamento di una serie fissa: icona delle frecce. */
  fisso?: boolean;
  /** Messo fuori dall'orario del barbiere: bordo tratteggiato e icona di avviso. */
  fuoriOrario?: boolean;
  /** Per lo screen reader, completo: "Mario Rossi, Taglio, dalle 9:30 alle 10:00, in corso". */
  etichetta: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

function BloccoAgendaBase({
  cliente,
  orario,
  servizio,
  stato,
  altezza,
  fisso = false,
  fuoriOrario = false,
  etichetta,
  onPress,
  style,
  testID,
}: PropsBloccoAgenda) {
  const scala = useScalaTesto();
  const colori = aspettoBlocco[stato];
  const dueRighe = altezza >= altezzaDueRighe(scala);
  const dettaglio = stato === 'nonVenuto' ? 'Non venuto' : servizio;
  const icone = Number(fisso) + Number(fuoriOrario);

  const contenuto = (
    <>
      {dueRighe ? (
        <>
          <Testo stile="blocco" colore={colori.nome} numberOfLines={1}>
            {cliente}
          </Testo>
          <Testo stile="bloccoDettaglio" colore={colori.dettaglio} numberOfLines={1} cifreFisse>
            {orario} · {dettaglio}
          </Testo>
        </>
      ) : (
        // Tre pezzi affiancati, ognuno tagliato dentro il blocco: l'ora resta intera, poi il nome,
        // per ultimo il servizio (un testo dentro un testo uscirebbe dal blocco sul sito).
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: tema.spazio.xxs }}>
          {/* L'ora non si taglia mai: cede prima il nome, poi il servizio. */}
          <Testo
            stile="bloccoDettaglio"
            colore={colori.dettaglio}
            cifreFisse
            style={{ flexShrink: 0 }}
          >
            {orario}
          </Testo>
          <Testo stile="blocco" colore={colori.nome} numberOfLines={1} style={{ flexShrink: 1 }}>
            {cliente}
          </Testo>
          <Testo
            stile="bloccoDettaglio"
            colore={colori.dettaglio}
            numberOfLines={1}
            style={{ flexShrink: 100 }}
          >
            · {dettaglio}
          </Testo>
        </View>
      )}
      {icone > 0 ? (
        <View
          style={{
            position: 'absolute',
            // Con una riga sola le icone stanno in linea con il testo.
            ...(dueRighe ? { top: tema.spazio.xxs } : { top: 0, bottom: 0 }),
            alignItems: 'center',
            right: tema.spazio.xxs,
            flexDirection: 'row',
            gap: tema.spazio.xxs,
          }}
        >
          {fuoriOrario ? (
            <Icona nome="errore" misura="blocco" colore={colori.nome} decorativa />
          ) : null}
          {fisso ? (
            <Icona nome="sincronizza" misura="blocco" colore={colori.nome} decorativa />
          ) : null}
        </View>
      ) : null}
    </>
  );

  const stileBlocco: ViewStyle = {
    height: altezza,
    overflow: 'hidden',
    borderRadius: tema.raggio.blocco,
    backgroundColor: tema.colori[colori.fondo],
    paddingHorizontal: tema.spazio.xs,
    paddingVertical: dueRighe ? tema.spazio.xxs : 0,
    // Spazio a destra per le icone, così il testo non ci finisce sotto.
    paddingRight: tema.spazio.xs + icone * (tema.agenda.icona + tema.spazio.xxs),
    justifyContent: dueRighe ? 'flex-start' : 'center',
    ...(fuoriOrario && {
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: tema.colori.bordoForte,
    }),
  };

  if (!onPress) {
    return (
      <View testID={testID} accessible accessibilityLabel={etichetta} style={[stileBlocco, style]}>
        {contenuto}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onKeyDown={spazioSuSito(onPress)}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      style={({ pressed }) => [
        stileBlocco,
        pressed && { opacity: tema.opacita.premutoPieno },
        style,
      ]}
    >
      {contenuto}
    </Pressable>
  );
}

/** In una giornata ce ne sono decine: si ridisegna solo se cambiano i suoi dati. */
export const BloccoAgenda = memo(BloccoAgendaBase);

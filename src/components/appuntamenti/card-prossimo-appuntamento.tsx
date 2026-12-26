// La card oro del prossimo appuntamento, la stessa in Home e in cima all'elenco (schermata 14):
// giorno e ora nel fuso del salone ("Gio 10 · 17:30", con il mese se non è quello in corso; per lo
// screen reader la data per esteso),
// servizio, barbiere e prezzo, "Aggiungi al calendario" e la pillola di destra. La Home chiede
// "Sposta", che resta finché l'appuntamento si sposta dall'app (`siPuoSpostare`: limite e servizio
// attivo) e poi diventa "Dettagli", anche con la schermata aperta; l'elenco chiede "Dettagli".
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { CardEvidenziata } from '@/components/card-evidenziata';
import { Pillola } from '@/components/pillola';
import { giornoEstesoEOra, giornoNumeroEOra, siPuoSpostare, useAdessoAl } from '@/lib/appuntamenti';
import { useAggiungiAlCalendario } from '@/lib/calendario/usa';
import { prezzoSeCe } from '@/lib/prezzo';
import { cosaAppuntamento, type Contatti, type ProssimoAppuntamento } from '@/lib/salone';
import { tema } from '@/theme';

export type DatiCardProssimo = Omit<ProssimoAppuntamento, 'servizioAttivo'> & {
  /** Fino a quando si sposta o si disdice dall'app; null se non si può più. */
  modificabileFino: Date | null;
  servizioAttivo: boolean;
};

export type PropsCardProssimoAppuntamento = {
  appuntamento: DatiCardProssimo;
  fuso: string;
  /** Per l'indirizzo nell'evento del calendario; null finché non arrivano. */
  contatti: Contatti | null;
  /** "sposta": "Sposta" finché si può spostare, poi "Dettagli". "dettagli": sempre "Dettagli". */
  pillola: 'sposta' | 'dettagli';
  onSposta?: () => void;
  onDettagli: () => void;
  /** Della card; le pillole hanno `<testID>-calendario`, `-sposta` e `-dettagli`. */
  testID: string;
};

export function CardProssimoAppuntamento({
  appuntamento: a,
  fuso,
  contatti,
  pillola,
  onSposta,
  onDettagli,
  testID,
}: PropsCardProssimoAppuntamento) {
  const calendario = useAggiungiAlCalendario(fuso, contatti, { annuncia: false });
  // Al limite "Sposta" diventa "Dettagli" anche se nel frattempo non cambia nient'altro.
  const adesso = useAdessoAl(pillola === 'sposta' ? [a.modificabileFino] : []);
  const siSposta =
    pillola === 'sposta' &&
    onSposta !== undefined &&
    siPuoSpostare(
      {
        stato: 'prenotato',
        modificabileFino: a.modificabileFino,
        servizio: { attivo: a.servizioAttivo },
      },
      adesso,
    );

  // Il prezzo grande in trasparenza è decorativo: scritto anche accanto al servizio, così si
  // legge e lo screen reader lo dice.
  const prezzo = prezzoSeCe(a.prezzoCentesimi);
  const cosa = cosaAppuntamento(a);
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <CardEvidenziata
        testID={testID}
        etichetta="Prossimo appuntamento"
        titolo={giornoNumeroEOra(a.inizio, fuso, adesso)}
        etichettaTitolo={giornoEstesoEOra(a.inizio, fuso, adesso)}
        sottotitolo={prezzo ? `${cosa} · ${prezzo}` : cosa}
        // Grande e tagliato dal bordo: senza lo spazio, o il simbolo uscirebbe tutto.
        numeroDiSfondo={prezzo?.replace(/\s/, '')}
      >
        <Pillola
          titolo="Aggiungi al calendario"
          variante="suOro"
          onPress={() =>
            void calendario.aggiungi({
              id: a.id,
              servizio: a.servizio ?? 'Appuntamento',
              barbiere: a.barbiere ?? 'il tuo barbiere',
              inizio: a.inizio,
              fine: a.fine,
            })
          }
          testID={`${testID}-calendario`}
        />
        {siSposta ? (
          <Pillola
            titolo="Sposta"
            etichetta="Sposta il prossimo appuntamento"
            variante="contornoSuOro"
            onPress={onSposta}
            testID={`${testID}-sposta`}
          />
        ) : (
          <Pillola
            titolo="Dettagli"
            etichetta="Dettagli del prossimo appuntamento"
            variante="contornoSuOro"
            onPress={onDettagli}
            testID={`${testID}-dettagli`}
          />
        )}
      </CardEvidenziata>
      {calendario.avviso ? (
        <AvvisoInLinea tipo="informazione">{calendario.avviso}</AvvisoInLinea>
      ) : null}
    </View>
  );
}

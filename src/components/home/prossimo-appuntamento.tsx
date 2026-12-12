// Card oro del prossimo appuntamento: servizio, barbiere, giorno e ora nel fuso del salone, con
// "Aggiungi al calendario" e "Sposta" (schermata 14 delle anteprime). Se l'appuntamento non si può
// più spostare dall'app (oltre il limite, `ore_limite_modifica` del salone, la stessa regola di
// `modificabile_fino` sul server) al posto di "Sposta" c'è "Dettagli", che spiega perché e come
// contattare il salone. Finché le regole non arrivano si mostra "Sposta": la schermata dello
// spostamento ricontrolla con il server e, se serve, porta al dettaglio.
import { router } from 'expo-router';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { CardEvidenziata, CardEvidenziataSkeleton } from '@/components/card-evidenziata';
import { Pillola } from '@/components/pillola';
import { useAggiungiAlCalendario } from '@/lib/calendario/usa';
import { adessoServer } from '@/lib/orologio';
import { useRegole } from '@/lib/prenotazione';
import {
  cosaAppuntamento,
  prezzoBreve,
  quandoAppuntamento,
  type Contatti,
  type ProssimoAppuntamento as Appuntamento,
} from '@/lib/salone';
import { tema } from '@/theme';

import { ErroreSezione } from './sezione';

type Props = {
  appuntamento: Appuntamento | null | undefined;
  fuso: string | undefined;
  /** Per l'indirizzo nell'evento del calendario; null finché non arrivano. */
  contatti: Contatti | null;
  errore: boolean;
  onRiprova: () => void;
};

export function ProssimoAppuntamento({ appuntamento, fuso, contatti, errore, onRiprova }: Props) {
  if (errore) return <ErroreSezione onRiprova={onRiprova} testID="errore-appuntamento" />;
  if (appuntamento === undefined || (appuntamento && !fuso)) return <CardEvidenziataSkeleton />;
  if (!appuntamento || !fuso) return null;
  let quando: string;
  try {
    quando = quandoAppuntamento(appuntamento, fuso);
  } catch {
    return <ErroreSezione onRiprova={onRiprova} testID="errore-appuntamento" />;
  }
  return (
    <CardConAzioni appuntamento={appuntamento} quando={quando} fuso={fuso} contatti={contatti} />
  );
}

function CardConAzioni({
  appuntamento,
  quando,
  fuso,
  contatti,
}: {
  appuntamento: Appuntamento;
  quando: string;
  fuso: string;
  contatti: Contatti | null;
}) {
  const calendario = useAggiungiAlCalendario(fuso, contatti, { annuncia: false });
  const regole = useRegole();
  const siSposta = siSpostaDallApp(
    appuntamento.inizio,
    regole.data?.oreLimiteModifica,
    adessoServer(),
  );

  // Il prezzo grande in trasparenza è decorativo: scritto anche accanto al servizio, così si
  // legge e lo screen reader lo dice.
  const prezzo = prezzoBreve(appuntamento.prezzoCentesimi);
  const cosa = cosaAppuntamento(appuntamento);
  const id = appuntamento.id;
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <CardEvidenziata
        testID="prossimo-appuntamento"
        etichetta="Prossimo appuntamento"
        titolo={quando}
        sottotitolo={prezzo ? `${cosa} · ${prezzo}` : cosa}
        numeroDiSfondo={prezzo}
      >
        <Pillola
          titolo="Aggiungi al calendario"
          variante="suOro"
          onPress={() =>
            void calendario.aggiungi({
              id,
              servizio: appuntamento.servizio ?? 'Appuntamento',
              barbiere: appuntamento.barbiere ?? 'il tuo barbiere',
              inizio: appuntamento.inizio,
              fine: appuntamento.fine,
            })
          }
          testID="home-calendario"
        />
        {siSposta ? (
          <Pillola
            titolo="Sposta"
            etichetta="Sposta il prossimo appuntamento"
            variante="contornoSuOro"
            onPress={() => router.push({ pathname: '/appuntamenti/sposta', params: { id } })}
            testID="home-sposta"
          />
        ) : (
          <Pillola
            titolo="Dettagli"
            etichetta="Dettagli del prossimo appuntamento"
            variante="contornoSuOro"
            onPress={() => router.push(`/appuntamenti/${id}`)}
            testID="home-dettagli"
          />
        )}
      </CardEvidenziata>
      {calendario.avviso ? (
        <AvvisoInLinea tipo="informazione">{calendario.avviso}</AvvisoInLinea>
      ) : null}
    </View>
  );
}

/**
 * Si sposta dall'app fino a `ore` ore prima dell'inizio (null: fino all'inizio). Con le regole non
 * ancora lette (`undefined`) si dice di sì: decide comunque il server.
 */
export function siSpostaDallApp(
  inizio: Date,
  ore: number | null | undefined,
  adesso: Date,
): boolean {
  if (ore === undefined) return true;
  return adesso.getTime() < inizio.getTime() - (ore ?? 0) * 3_600_000;
}

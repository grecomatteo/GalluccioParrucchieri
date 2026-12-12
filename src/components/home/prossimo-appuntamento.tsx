// Card oro del prossimo appuntamento: servizio, barbiere, giorno e ora nel fuso del salone, con
// "Aggiungi al calendario" e "Sposta" (schermata 14 delle anteprime). Se l'appuntamento non si può
// più spostare dall'app (oltre il limite) al posto di "Sposta" c'è "Dettagli", che spiega perché e
// come contattare il salone. Finché l'elenco non dice il limite si mostra "Sposta": la schermata
// dello spostamento ricontrolla e, se serve, porta al dettaglio.
import { router } from 'expo-router';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { CardEvidenziata, CardEvidenziataSkeleton } from '@/components/card-evidenziata';
import { Pillola } from '@/components/pillola';
import { modificabile, useMieiAppuntamenti } from '@/lib/appuntamenti';
import { useAggiungiAlCalendario } from '@/lib/calendario/usa';
import { adessoServer } from '@/lib/orologio';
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
  const miei = useMieiAppuntamenti();
  const nellElenco = miei.data?.find((a) => a.id === appuntamento.id);
  const siSposta = nellElenco ? modificabile(nellElenco, adessoServer()) : true;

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

// Chi può entrare (specifica della tappa 3, T3-13): chi ha un ruolo nel gestionale, con email,
// ruolo e la scheda di barbiere collegata (anche per il proprietario che è anche barbiere). Da qui
// si aggiunge una persona o si apre una per cambiarne o toglierne l'accesso. Solo il proprietario:
// l'email dello staff non la vede nessun altro.
import { router } from 'expo-router';
import { View } from 'react-native';

import { ErroreSezione } from '@/components/home/sezione';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { nomeAccesso, useAccessi, useSoloLettura, type PersonaStaff } from '@/lib/gestionale';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ChiPuoEntrare() {
  return (
    <>
      <TitoloPagina titolo="Chi può entrare" />
      <SoloProprietario>
        <ColonnaGestionale testID="accessi">
          <View style={{ gap: tema.spazio.xs }}>
            <Titolo livello="m">Chi può entrare.</Titolo>
            <Testo colore="testoSecondario">
              Per dare l’accesso a un barbiere: si registra nell’app come un cliente e conferma
              l’email, poi tu scrivi qui la sua email.
            </Testo>
          </View>
          <Elenco />
        </ColonnaGestionale>
      </SoloProprietario>
    </>
  );
}

/**
 * "Proprietario e barbiere · luigi@…", con la scheda solo se non si capisce dal nome: "Luigi G." è
 * la scheda di Luigi Galluccio, "Emanuele I." di "Emanuele" va scritta. Lo spazio prima del punto
 * non va a capo: il punto non apre mai una riga.
 */
export function descrizionePersona(p: PersonaStaff): string {
  const ruolo = nomeAccesso(p);
  const radice = p.barbiere?.replace(/\.+$/, '').trim() ?? '';
  const ovvia =
    radice !== '' && p.nome.toLocaleLowerCase('it').startsWith(radice.toLocaleLowerCase('it'));
  const scheda = p.barbiere && !ovvia ? ` (scheda: ${p.barbiere})` : '';
  return `${ruolo}${scheda}\u00a0· ${p.email}`;
}

function Elenco() {
  const accessi = useAccessi();
  const soloLettura = useSoloLettura();
  const io = useSessione().sessione?.user.id ?? null;

  if (accessi.data === undefined) {
    return accessi.isError ? (
      <ErroreSezione onRiprova={() => void accessi.refetch()} testID="errore-accessi" />
    ) : (
      <GruppoSkeleton etichetta="Caricamento di chi può entrare">
        <View style={{ gap: tema.spazio.s }} testID="attesa-accessi">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    );
  }

  const { persone } = accessi.data;
  return (
    <>
      <View style={{ gap: tema.spazio.s }}>
        <Etichetta>{persone.length === 1 ? '1 persona' : `${persone.length} persone`}</Etichetta>
        <GruppoRighe testID="elenco-accessi">
          {persone.map((p, i) => (
            <RigaDiElenco
              key={p.utenteId}
              testID={`persona-${p.utenteId}`}
              titolo={p.utenteId === io ? `${p.nome} (tu)` : p.nome}
              sottotitolo={descrizionePersona(p)}
              icona={p.proprietario ? 'scudo' : 'forbici'}
              onPress={() =>
                router.push({ pathname: '/salone/persona', params: { utente: p.utenteId } })
              }
              separatore={i < persone.length - 1}
            />
          ))}
        </GruppoRighe>
      </View>
      <View style={{ alignItems: 'flex-start' }}>
        <Pulsante
          titolo="Aggiungi una persona"
          icona="profilo"
          variante="secondario"
          disattivato={soloLettura}
          onPress={() => router.push('/salone/persona')}
        />
      </View>
    </>
  );
}

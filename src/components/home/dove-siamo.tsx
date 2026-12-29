// "Dove siamo": indirizzo con "Indicazioni" e "Chiama" (card indirizzo al posto della mappa,
// decisione T1-01) e l'orario della settimana nel fuso del salone, con oggi evidenziato.
// Niente "aperto ora": le chiusure straordinarie le legge solo lo staff (specifica, "Home").
import { Platform, View } from 'react-native';

import { ariaSito } from '@/components/accessibilita';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { adessoServer } from '@/lib/orologio';
import {
  collegamentiContatti,
  partiNelFuso,
  raggruppaGiorni,
  senzaOrari,
  settimanaOrari,
  telefonoLeggibile,
  type DatiSalone,
  type GiornoOrario,
} from '@/lib/salone';
import { tema, useLarghezza } from '@/theme';

import { apriCollegamento } from './apri';

/**
 * La settimana nel fuso del salone, con "oggi" dall'ora del server; con un fuso illeggibile nessun
 * giorno è "oggi".
 */
export function settimanaDelSalone(
  salone: DatiSalone,
  adesso: Date = adessoServer(),
): GiornoOrario[] {
  let oggi: GiornoOrario['giorno'] | 0 = 0;
  try {
    oggi = partiNelFuso(adesso, salone.fuso).giornoSettimana;
  } catch {
    oggi = 0;
  }
  return settimanaOrari(salone.orari, oggi as GiornoOrario['giorno']);
}

export function DoveSiamo({ salone }: { salone: DatiSalone }) {
  const larga = useLarghezza() === 'larga';
  const { indirizzo, citta } = salone.contatti;
  const collegamenti = collegamentiContatti(salone.contatti, Platform.OS);
  const indirizzoPresente = Boolean(indirizzo || citta);

  const bloccoIndirizzo = indirizzoPresente ? (
    <View style={{ gap: tema.spazio.m, flex: larga ? 1 : undefined }} testID="indirizzo">
      <View style={{ gap: tema.spazio.xxs }}>
        <Titolo livello={larga ? 'l' : 'm'} {...ariaSito({ 'aria-level': 3 })}>
          {indirizzo ?? citta ?? ''}
        </Titolo>
        {indirizzo && citta ? <Testo colore="testoSecondario">{citta}</Testo> : null}
        {/* Al computer "Chiama" non basta: il numero si legge e si fa dal telefono. */}
        {larga && salone.contatti.telefono ? (
          <Testo colore="testoSecondario" cifreFisse>
            {telefonoLeggibile(salone.contatti.telefono)}
          </Testo>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
        {collegamenti.mappa ? (
          <Pulsante
            titolo="Indicazioni"
            icona="indicazioni"
            variante="secondario"
            etichetta="Indicazioni per il salone"
            onPress={() => apriCollegamento(collegamenti.mappa as string)}
          />
        ) : null}
        {collegamenti.telefono ? (
          <Pulsante
            titolo="Chiama"
            icona="telefono"
            variante="secondario"
            etichetta="Chiama il salone"
            onPress={() => apriCollegamento(collegamenti.telefono as string)}
          />
        ) : null}
      </View>
    </View>
  ) : null;

  return (
    <View style={{ gap: tema.spazio.dentroUnGruppo }} testID="dove-siamo">
      <Titolo livello="s">Dove siamo</Titolo>
      <View
        style={{
          flexDirection: larga ? 'row' : 'column',
          gap: larga ? tema.spazio.xxl : tema.spazio.l,
          alignItems: 'flex-start',
        }}
      >
        {bloccoIndirizzo}
        <View style={{ flex: larga ? 1 : undefined, alignSelf: 'stretch' }}>
          <Orari salone={salone} />
        </View>
      </View>
    </View>
  );
}

/** L'orario della settimana nel fuso del salone: i giorni uguali in una riga, quella di oggi in chiaro. */
function Orari({ salone }: { salone: DatiSalone }) {
  const settimana = settimanaDelSalone(salone);
  if (senzaOrari(settimana)) {
    return (
      <Testo colore="testoSecondario" testID="orari-non-disponibili">
        Orari non disponibili.
      </Testo>
    );
  }
  const oggi = settimana.find((g) => g.oggi)?.nome.toLowerCase();
  return (
    <View testID="orari">
      <Testo stile="riga" accessibilityRole="header" style={{ paddingBottom: tema.spazio.xs }}>
        Orari
      </Testo>
      {raggruppaGiorni(settimana).map((g) => {
        const orario = g.fasce.length > 0 ? g.fasce.join(' · ') : 'Chiuso';
        const gruppo = g.nome.includes('–');
        const giorno = g.oggi && !gruppo ? `${g.nome}, oggi` : g.nome;
        // In un gruppo di più giorni il colore non basta a dire quale è oggi: lo dice la riga sotto.
        const quale = g.oggi && gruppo ? `Oggi, ${oggi}` : null;
        const nome = gruppo ? `Da ${g.nome.toLowerCase().replace(' –', ' a')}` : giorno;
        const detto = quale ? `${nome}, oggi è ${oggi}` : nome;
        return (
          <View
            key={g.giorno}
            accessible
            accessibilityLabel={`${detto}: ${g.fasce.length > 0 ? g.fasce.join(', ') : 'chiuso'}`}
            testID={g.oggi ? 'orario-oggi' : undefined}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: tema.spazio.s,
              paddingVertical: tema.spazio.s,
              borderTopWidth: 1,
              borderTopColor: tema.colori.bordo,
            }}
          >
            <View style={{ flexShrink: 1 }}>
              <Testo
                stile={g.oggi ? 'riga' : 'corpo'}
                colore={g.oggi ? 'testo' : 'testoSecondario'}
              >
                {giorno}
              </Testo>
              {quale ? <Testo stile="secondario">{quale}</Testo> : null}
            </View>
            <Testo
              stile={g.oggi ? 'riga' : 'corpo'}
              colore={g.oggi ? 'testo' : 'testoSecondario'}
              cifreFisse
            >
              {orario}
            </Testo>
          </View>
        );
      })}
    </View>
  );
}

export function DoveSiamoSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento di indirizzo e orari">
      <View style={{ gap: tema.spazio.s }}>
        <Skeleton larghezza="30%" altezza={tema.spazio.l} />
        <Skeleton larghezza="70%" altezza={tema.spazio.xl} />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} altezza={tema.spazio.l} />
        ))}
      </View>
    </GruppoSkeleton>
  );
}

/** Su schermo largo, accanto al saluto: l'orario di oggi, l'indirizzo e "Indicazioni". */
export function Oggi({ salone }: { salone: DatiSalone }) {
  const oggi = settimanaDelSalone(salone).find((g) => g.oggi);
  const indirizzo = salone.contatti.indirizzo ?? salone.contatti.citta;
  const mappa = collegamentiContatti(salone.contatti, Platform.OS).mappa;
  if (!oggi && !indirizzo) return null;
  const orario = oggi ? (oggi.fasce.length > 0 ? oggi.fasce.join(' · ') : 'Chiuso') : null;
  return (
    <View
      testID="oggi"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: tema.spazio.s,
        padding: tema.spazio.l,
        borderRadius: tema.raggio.card,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <View style={{ flexShrink: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga">Oggi</Testo>
        {orario ? (
          <Testo stile="secondario" cifreFisse>
            {orario}
          </Testo>
        ) : null}
        {indirizzo ? <Testo stile="secondario">{indirizzo}</Testo> : null}
      </View>
      {mappa ? (
        <Pulsante
          titolo="Indicazioni"
          icona="indicazioni"
          variante="secondario"
          etichetta="Indicazioni per il salone"
          onPress={() => apriCollegamento(mappa)}
        />
      ) : null}
    </View>
  );
}

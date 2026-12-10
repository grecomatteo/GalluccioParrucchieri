// Catalogo dei componenti del design system, ognuno in ogni stato. Serve per gli screenshot da
// mostrare a Matteo e per la revisione; si apre solo in sviluppo (/catalogo).
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvvisoInLinea } from '@/components/avviso';
import { Icona, icone, type NomeIcona } from '@/components/icona';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { tema, type NomeStile } from '@/theme';

function Sezione({ nome, children }: { nome: string; children: ReactNode }) {
  return (
    <View style={{ gap: tema.spazio.s, marginTop: tema.spazio.sopraUnTitoloDiSezione }}>
      <Titolo livello="s">{nome}</Titolo>
      {children}
    </View>
  );
}

const stili: NomeStile[] = ['numero', 'riga', 'pulsante', 'corpo', 'secondario', 'etichetta'];

export function Catalogo() {
  const margini = useSafeAreaInsets();
  const nulla = () => undefined;
  return (
    <ScrollView
      style={{ backgroundColor: tema.colori.sfondo }}
      contentContainerStyle={{
        paddingHorizontal: tema.spazio.margineSchermata,
        paddingTop: margini.top + tema.spazio.l,
        paddingBottom: margini.bottom + tema.spazio.xxl,
        gap: tema.spazio.s,
      }}
    >
      <Etichetta>Design system</Etichetta>
      <Titolo livello="l">Catalogo.</Titolo>

      <Sezione nome="Titoli">
        <Titolo livello="xl">Ci vediamo.</Titolo>
        <Titolo livello="l">È ora?</Titolo>
        <Titolo livello="m">Cosa facciamo?</Titolo>
        <Titolo livello="s">I barbieri</Titolo>
      </Sezione>

      <Sezione nome="Testo">
        {stili.map((stile) => (
          <Testo key={stile} stile={stile} cifreFisse={stile === 'numero'}>
            {stile === 'numero' ? '17:30 · 22€' : `Stile ${stile}: Sfumatura con Luigi`}
          </Testo>
        ))}
        <Etichetta>Prossimo appuntamento</Etichetta>
      </Sezione>

      <Sezione nome="Pulsanti">
        <Pulsante titolo="Conferma" onPress={nulla} />
        <Pulsante titolo="Conferma" onPress={nulla} inCaricamento />
        <Pulsante titolo="Conferma" onPress={nulla} disattivato />
        <Pulsante titolo="Indicazioni" icona="indicazioni" variante="secondario" onPress={nulla} />
        <Pulsante titolo="Esci" variante="secondario" onPress={nulla} disattivato />
        <Pulsante titolo="Elimina account" variante="pericolo" onPress={nulla} />
      </Sezione>

      <Sezione nome="Icone">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.m }}>
          {(Object.keys(icone) as NomeIcona[]).map((nome) => (
            <View key={nome} style={{ alignItems: 'center', gap: tema.spazio.xxs }}>
              <Icona nome={nome} misura="menu" etichetta={nome} />
              <Testo stile="secondario">{nome}</Testo>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: tema.spazio.m }}>
          <Icona nome="home" misura="menu" peso="fill" etichetta="Home, attiva" />
          <Icona nome="forbici" misura="tessera" peso="fill" colore="oro" etichetta="Forbici" />
          <Icona nome="avanti" peso="bold" colore="testoTenue" etichetta="Avanti" />
        </View>
      </Sezione>

      <Sezione nome="Avvisi">
        <AvvisoInLinea>Il codice non è giusto. Controlla l&apos;email e riprova.</AvvisoInLinea>
        <AvvisoInLinea tipo="informazione">Ti abbiamo mandato un codice a 6 cifre.</AvvisoInLinea>
      </Sezione>

      <Sezione nome="Skeleton">
        <GruppoSkeleton etichetta="Carico il prossimo appuntamento" style={{ gap: tema.spazio.s }}>
          <Skeleton altezza={tema.misura.pulsantePrincipale * 2} raggio="card" />
          <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
            {[0, 1, 2, 3].map((n) => (
              <Skeleton
                key={n}
                larghezza={tema.misura.tesseraIcona}
                altezza={tema.misura.tesseraIcona}
                raggio="riga"
              />
            ))}
          </View>
          <Skeleton larghezza="60%" altezza={tema.testo.riga.stile.fontSize ?? 0} />
          <Skeleton larghezza="40%" altezza={tema.testo.secondario.stile.fontSize ?? 0} />
        </GruppoSkeleton>
      </Sezione>
    </ScrollView>
  );
}

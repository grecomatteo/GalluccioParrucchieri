// Catalogo dei componenti del design system, ognuno in ogni stato. Serve per gli screenshot da
// mostrare a Matteo e per la revisione; si apre solo in sviluppo (/catalogo).
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BloccoAgenda, RigaOra, ZonaTratteggiata } from '@/components/agenda';
import { AvanzamentoPassi } from '@/components/avanzamento-passi';
import { Avatar, AvatarSkeleton } from '@/components/avatar';
import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { BarraAlta } from '@/components/barra-alta';
import { BarraMenu, type VoceMenu } from '@/components/barra-menu';
import { BarraRiepilogo } from '@/components/barra-riepilogo';
import { Campo } from '@/components/campo';
import { CampoCodice } from '@/components/campo-codice';
import { CampoPrezzo } from '@/components/campo-prezzo';
import { CampoSuggerimenti } from '@/components/campo-suggerimenti';
import { Card } from '@/components/card';
import { CardEvidenziata, CardEvidenziataSkeleton } from '@/components/card-evidenziata';
import { CartaFedelta } from '@/components/carta-fedelta';
import { misureCarta } from '@/components/carta-fedelta/disposizione';
import { QrSconto } from '@/components/carta/qr';
import { Casella } from '@/components/casella';
import { ElencoRiordinabile } from '@/components/elenco-riordinabile';
import { ErroreSezione } from '@/components/errore-sezione';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Icona, icone, type NomeIcona } from '@/components/icona';
import { Interruttore } from '@/components/interruttore';
import { IntervalloDate, type Intervallo } from '@/components/intervallo-date';
import { Intestazione } from '@/components/intestazione';
import { EsitoPagina } from '@/components/intestazione/esito';
import { IntestazionePersona } from '@/components/intestazione/persona';
import { Logo } from '@/components/logo';
import { Marchio } from '@/components/marchio';
import { PannelloDalBasso } from '@/components/pannello';
import { Pillola } from '@/components/pillola';
import { PrimoPosto } from '@/components/primo-posto';
import { Pulsante } from '@/components/pulsante';
import { PulsanteAccesso } from '@/components/pulsante-accesso';
import { PulsanteIcona } from '@/components/pulsante-icona';
import { PulsanteNuovo } from '@/components/pulsante-nuovo';
import { CampoDurata, CampoOra, useLarghezzaRegolatore } from '@/components/regolatore';
import { GruppoRighe, Riga, RigaDiElenco } from '@/components/riga';
import { RigaPostoLibero, RigaPostoLiberoSkeleton } from '@/components/riga-posto-libero';
import { RigaScelta } from '@/components/riga-scelta';
import { RigaSelezionabile, RigaSelezionabileSkeleton } from '@/components/riga-selezionabile';
import { RigaDoppia } from '@/components/riga/doppia';
import { SceltaBarbiere, SceltaBarbiereSkeleton } from '@/components/scelta-barbiere';
import { Sezione } from '@/components/sezione';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { TesseraIcona } from '@/components/tessera';
import { GiorniSkeleton, TesseraGiorno } from '@/components/tessera-giorno';
import { TesseraNumero } from '@/components/tessera-numero';
import { OrariSkeleton, TesseraOrario } from '@/components/tessera-orario';
import { Testata } from '@/components/testata';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { tema, type NomeStile } from '@/theme';

import { CartaVivaDiProva } from './carta-viva-di-prova';

// Dati di esempio del catalogo: nell'app nomi e orari arrivano dal database.
const vociMenu: VoceMenu<'home' | 'prenota' | 'carta' | 'profilo'>[] = [
  { chiave: 'home', nome: 'Home', icona: 'home' },
  { chiave: 'prenota', nome: 'Prenota', icona: 'prenota' },
  { chiave: 'carta', nome: 'Carta', icona: 'carta' },
  { chiave: 'profilo', nome: 'Profilo', icona: 'profilo' },
];
const barbieri = ['Luigi', 'Dario', 'Kevin', 'Teo'];

const stili: NomeStile[] = ['numero', 'riga', 'pulsante', 'corpo', 'secondario', 'etichetta'];

export function Catalogo() {
  const margini = useSafeAreaInsets();
  const nulla = () => undefined;
  const [voceAttiva, setVoceAttiva] = useState<(typeof vociMenu)[number]['chiave']>('home');
  const [barbiere, setBarbiere] = useState('Luigi');
  const [pannelloAperto, setPannelloAperto] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [promemoria, setPromemoria] = useState(true);
  const [email, setEmail] = useState('marco.rossi@email.it');
  const [parola, setParola] = useState('');
  const [codice, setCodice] = useState('482');
  const [servizio, setServizio] = useState('Sfumatura');
  const [giorno, setGiorno] = useState(10);
  const [orario, setOrario] = useState('17:30');
  const [sceltaBarbiere, setSceltaBarbiere] = useState('Chiunque');
  return (
    <ScrollView
      style={{ backgroundColor: tema.colori.sfondo }}
      contentContainerStyle={{
        paddingHorizontal: tema.spazio.margineSchermata,
        paddingTop: margini.top + tema.spazio.l,
        paddingBottom: margini.bottom + tema.spazio.xxl,
        gap: tema.spazio.xl,
      }}
    >
      <Intestazione titolo="Catalogo." livello="l">
        Ogni pezzo dell’app, in ogni stato. Quale usare: docs/guida/componenti.md.
      </Intestazione>

      <Sezione titolo="Pagina">
        <Intestazione
          titolo="Barbieri."
          azione={<PulsanteNuovo etichetta="Nuovo barbiere" onPress={nulla} />}
        >
          Il titolo e la frase che dice a cosa serve la pagina.
        </Intestazione>
        <IntestazionePersona nome="Marco Rossi" sopra="Cliente dal 2025">
          <Testo stile="secondario">marco.rossi@esempio.it</Testo>
        </IntestazionePersona>
        <Sezione
          misura="gruppo"
          titolo="Un gruppo"
          azione={{ titolo: 'Aggiungi', etichetta: 'Aggiungi una voce', onPress: nulla }}
        >
          <Testo stile="secondario">Poche righe o campi con un titolo loro.</Testo>
        </Sezione>
        <EsitoPagina
          titolo="Cliente non trovato."
          azione={{ titolo: 'Torna ai clienti', onPress: nulla }}
        >
          Forse è stato tolto. Lo trovi nell’elenco, se c’è ancora.
        </EsitoPagina>
        <ErroreSezione onRiprova={nulla} />
      </Sezione>

      <Sezione titolo="Card">
        <Card>
          <Testo stile="riga">Normale</Testo>
          <Testo stile="secondario">Un riquadro a sé.</Testo>
        </Card>
        <Card filo="oro" onPress={nulla} etichetta="Si tocca">
          <Testo stile="riga">Si tocca</Testo>
          <Testo stile="secondario">Il filo oro: adesso conta questa.</Testo>
        </Card>
        <Card forma="riga" spazio="stretto" filo="scelta">
          <Testo stile="riga">Stretta e scelta</Testo>
        </Card>
        <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
          <View style={{ flex: 1 }}>
            <TesseraNumero valore={128} nome="Appuntamenti" righe={['12 in più']} oro />
          </View>
          <View style={{ flex: 1 }}>
            <TesseraNumero valore={9} nome="Non venuti" righe={['2 in meno']} />
          </View>
        </View>
      </Sezione>

      <Sezione titolo="Titoli">
        <Titolo livello="xl">Ci vediamo.</Titolo>
        <Titolo livello="l">È ora?</Titolo>
        <Titolo livello="m">Cosa facciamo?</Titolo>
        <Titolo livello="s">I barbieri</Titolo>
      </Sezione>

      <Sezione titolo="Testo">
        {stili.map((stile) => (
          <Testo key={stile} stile={stile} cifreFisse={stile === 'numero'}>
            {stile === 'numero' ? '17:30 · 22 €' : `Stile ${stile}: Sfumatura con Luigi`}
          </Testo>
        ))}
        <Etichetta>Prossimo appuntamento</Etichetta>
      </Sezione>

      <Sezione titolo="Pulsanti">
        <Pulsante titolo="Conferma" onPress={nulla} />
        <Pulsante titolo="Prenota" icona="prenota" grande onPress={nulla} />
        <Pulsante titolo="Conferma" onPress={nulla} inCaricamento />
        <Pulsante titolo="Conferma" onPress={nulla} disattivato />
        <Pulsante titolo="Indicazioni" icona="indicazioni" variante="secondario" onPress={nulla} />
        <Pulsante titolo="Esci" variante="secondario" onPress={nulla} disattivato />
        <Pulsante titolo="Elimina account" variante="pericolo" onPress={nulla} />
        <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
          <PulsanteIcona icona="indietro" etichetta="Indietro" onPress={nulla} />
          <PulsanteIcona icona="telefono" etichetta="Chiama" aspetto="contorno" onPress={nulla} />
        </View>
      </Sezione>

      <Sezione titolo="Card evidenziata">
        <CardEvidenziata
          etichetta="Prossimo appuntamento"
          titolo="Gio · 17:30"
          sottotitolo="Sfumatura e barba con Luigi"
        >
          <Pulsante titolo="Aggiungi al calendario" variante="secondario" onPress={nulla} />
        </CardEvidenziata>
      </Sezione>

      <Sezione titolo="Tessere">
        <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
          <TesseraIcona
            marchio="whatsapp"
            etichetta="Scrivi al salone su WhatsApp"
            onPress={nulla}
            style={{ flex: 1 }}
          />
          <TesseraIcona
            icona="telefono"
            etichetta="Chiama il salone"
            onPress={nulla}
            style={{ flex: 1 }}
          />
          <TesseraIcona
            icona="mappa"
            etichetta="Apri la mappa"
            onPress={nulla}
            style={{ flex: 1 }}
          />
          <TesseraIcona
            marchio="instagram"
            etichetta="Apri Instagram del salone"
            onPress={nulla}
            style={{ flex: 1 }}
          />
        </View>
      </Sezione>

      <Sezione titolo="Avatar">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {barbieri.map((nome) => (
            <Pressable
              key={nome}
              onPress={() => setBarbiere(nome)}
              accessibilityRole="button"
              accessibilityLabel={nome}
              aria-selected={nome === barbiere}
              style={{ alignItems: 'center', gap: tema.spazio.xxs }}
            >
              <Avatar nome={nome} selezionato={nome === barbiere} decorativo />
              <Testo stile="riga">{nome}</Testo>
            </Pressable>
          ))}
        </View>
      </Sezione>

      <Sezione titolo="Righe">
        <View>
          <RigaDiElenco
            titolo="Marco Rossi"
            sottotitolo="Ultimo taglio 2 settimane fa"
            valore="12"
          />
          <RigaDiElenco
            titolo="Notifiche"
            sottotitolo="Promemoria il giorno prima"
            onPress={nulla}
          />
          <RigaDiElenco titolo="Privacy" onPress={nulla} separatore={false} />
        </View>
        <GruppoRighe>
          <RigaDiElenco
            titolo="Telefono"
            sottotitolo="In una card"
            icona="telefono"
            onPress={nulla}
          />
          <RigaDiElenco titolo="WhatsApp" marchio="whatsapp" onPress={nulla} />
          <Riga
            etichetta="Martedì 15 dicembre"
            separatore={false}
            comando={<Pillola titolo="Tieni" onPress={nulla} />}
          >
            <Testo stile="riga">Martedì 15 dicembre</Testo>
            <Testo stile="secondario">Una riga con un comando suo</Testo>
          </Riga>
        </GruppoRighe>
        <RigaDoppia
          etichetta="Durata: 30 min"
          sinistra={<Testo colore="testoSecondario">Durata</Testo>}
          destra={<Testo stile="riga">30 min</Testo>}
        />
      </Sezione>

      <Sezione titolo="Prenotazione">
        <AvanzamentoPassi passo={2} totale={3} />
        <GruppoScelte nome="Servizio" style={{ gap: tema.spazio.s }}>
          {[
            {
              nome: 'Taglio',
              durata: '30 min',
              descrizione: 'Forbici o macchinetta',
              prezzo: '18 €',
            },
            {
              nome: 'Sfumatura',
              durata: '40 min',
              descrizione: 'Bassa, media o alta',
              prezzo: '22 €',
            },
          ].map((s) => (
            <RigaSelezionabile
              key={s.nome}
              titolo={s.nome}
              dettaglio={s.durata}
              sottotitolo={s.descrizione}
              valore={s.prezzo}
              selezionata={servizio === s.nome}
              onPress={() => setServizio(s.nome)}
            />
          ))}
          <RigaSelezionabile
            titolo="Barba"
            dettaglio="20 min"
            valore="12 €"
            nota="Ne hai già uno: Gio 10 · 17:30"
            selezionata={false}
            onPress={nulla}
          />
        </GruppoScelte>
        <GruppoSkeleton>
          <RigaSelezionabileSkeleton />
        </GruppoSkeleton>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <GruppoScelte nome="Barbiere" style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
            {['Chiunque', ...barbieri].map((nome) => (
              <SceltaBarbiere
                key={nome}
                nome={nome}
                chiunque={nome === 'Chiunque'}
                selezionato={sceltaBarbiere === nome}
                onPress={() => setSceltaBarbiere(nome)}
              />
            ))}
          </GruppoScelte>
        </ScrollView>
        <GruppoSkeleton>
          <View style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
            <SceltaBarbiereSkeleton />
            <SceltaBarbiereSkeleton />
          </View>
        </GruppoSkeleton>
        <PrimoPosto barbiere="Luigi" quando="domani alle 9:30" onPrendilo={nulla} />
        <PrimoPosto barbiere="Luigi" quando="domani alle 9:30" onPrendilo={nulla} inCaricamento />
        <View>
          <RigaPostoLibero
            quando="Oggi alle 18:15"
            barbiere="Dario"
            onPrendilo={nulla}
            principale
          />
          <RigaPostoLibero
            quando="Domani alle 9:30"
            barbiere="Luigi"
            onPrendilo={nulla}
            separatore={false}
          />
          <GruppoSkeleton>
            <RigaPostoLiberoSkeleton />
          </GruppoSkeleton>
        </View>
        <GruppoScelte nome="Giorno" style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
          {[
            { n: 9, sigla: 'Mer', nome: 'Mercoledì' },
            { n: 10, sigla: 'Gio', nome: 'Giovedì' },
            { n: 11, sigla: 'Ven', nome: 'Venerdì' },
          ].map((g) => (
            <TesseraGiorno
              key={g.n}
              sigla={g.sigla}
              numero={g.n}
              selezionato={giorno === g.n}
              onPress={() => setGiorno(g.n)}
              etichetta={`${g.nome} ${g.n} dicembre, 6 orari liberi`}
              style={{ flex: 1 }}
            />
          ))}
        </GruppoScelte>
        <GruppoScelte nome="Orario" style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
          {['15:45', '16:30', '17:30'].map((ora) => (
            <TesseraOrario
              key={ora}
              ora={ora}
              selezionato={orario === ora}
              onPress={() => setOrario(ora)}
              etichetta={`Giovedì ${giorno} dicembre, ${ora}, libero`}
              style={{ flex: 1 }}
            />
          ))}
        </GruppoScelte>
        <GruppoSkeleton>
          <View style={{ gap: tema.spazio.xs }}>
            <GiorniSkeleton />
            <OrariSkeleton righe={1} />
          </View>
        </GruppoSkeleton>
        <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
          <Pillola titolo="Prendilo" variante="principale" onPress={nulla} />
          <Pillola titolo="Riprenota" onPress={nulla} />
          <Pillola titolo="Sposta" onPress={nulla} disattivata />
        </View>
        <BarraRiepilogo
          titolo="Gio 10 · 17:30"
          sottotitolo="Sfumatura · Luigi · 40 min"
          azione="Conferma"
          onAzione={nulla}
        />
      </Sezione>

      <Sezione titolo="Barra del menu">
        <BarraMenu voci={vociMenu} attiva={voceAttiva} onSeleziona={setVoceAttiva} />
      </Sezione>

      <Sezione titolo="Barra in alto (schermo largo)">
        <BarraAlta
          voci={vociMenu}
          attiva={voceAttiva}
          onSeleziona={setVoceAttiva}
          marchio={<Logo posto="barraAlta" decorativo />}
          etichettaMarchio="Galluccio Parrucchieri, vai alla Home"
          onMarchio={nulla}
        />
      </Sezione>

      <Sezione titolo="Testata e azioni scritte">
        <Testata etichetta="Home" onIndietro={nulla} />
        <AzioneTesto titolo="Password dimenticata?" onPress={nulla} />
        <AzioneTesto titolo="Invia di nuovo" colore="oro" onPress={nulla} />
      </Sezione>

      <Sezione titolo="Campi">
        <Campo
          etichetta="Email"
          icona="email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          autoCapitalize="none"
        />
        <Campo
          etichetta="Password"
          icona="lucchetto"
          password
          value={parola}
          onChangeText={setParola}
          aiuto="Almeno 8 caratteri."
          autoComplete="new-password"
        />
        <Campo etichetta="Nome" value="" errore="Scrivi il tuo nome." />
        <Campo etichetta="Campo disattivato" value="Non si cambia" disattivato />
      </Sezione>

      <Sezione titolo="Riga di scelta">
        <View>
          <RigaScelta
            icona="forbici"
            nome="Servizio"
            valore="Taglio · 30 min · 18 €"
            onPress={() => undefined}
          />
          <RigaScelta icona="clienti" nome="Barbiere" valore={null} onPress={() => undefined} />
          <RigaScelta
            icona="orario"
            nome="Giorno e ora"
            valore={null}
            motivo="Prima scegli servizio e barbiere"
            onPress={() => undefined}
            separatore={false}
          />
        </View>
      </Sezione>

      <Sezione titolo="Campo con suggerimenti">
        <CampoSuggerimenti
          etichetta="Chi viene"
          valore="Fr"
          onCambia={nulla}
          suggerimenti={[
            {
              id: 'c1',
              nome: 'Franco D.',
              pezzi: [
                { testo: 'Fr', evidenza: true },
                { testo: 'anco D.', evidenza: false },
              ],
              sottotitolo: 'tel. …000, 22 tagli',
            },
            {
              id: 'k1',
              nome: 'Franco P.',
              pezzi: [
                { testo: 'Fr', evidenza: true },
                { testo: 'anco P.', evidenza: false },
              ],
              sottotitolo: 'Senza app · 1 taglio',
            },
          ]}
          inAttesa={false}
          errore={false}
          onRiprova={nulla}
          onScegli={nulla}
          vuoto="Nessun cliente con questo nome."
          nuovo={{
            titolo: 'Usa «Fr» come nome nuovo',
            sottotitolo: 'Non è tra i clienti: lo segni senza app',
            onPress: nulla,
          }}
        />
      </Sezione>

      <Sezione titolo="Elenco riordinabile">
        <ElencoDiProva />
      </Sezione>

      <Sezione titolo="Campi del gestionale">
        <CampiGestionaleDiProva />
      </Sezione>

      <Sezione titolo="Codice">
        <CampoCodice valore={codice} onCambia={setCodice} />
        <CampoCodice valore="111111" onCambia={nulla} errore="Il codice non è giusto." />
      </Sezione>

      <Sezione titolo="Accesso">
        <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
          <PulsanteAccesso etichetta="Continua con Apple" fondo="marchi" onPress={nulla}>
            <Marchio nome="apple" />
          </PulsanteAccesso>
          <PulsanteAccesso etichetta="Continua con Google" fondo="marchi" onPress={nulla}>
            <Marchio nome="google" />
          </PulsanteAccesso>
          <PulsanteAccesso etichetta="Continua con l’email" fondo="oro" onPress={nulla}>
            <Icona nome="email" misura="tessera" colore="suOro" decorativa />
          </PulsanteAccesso>
        </View>
        <View style={{ flexDirection: 'row', gap: tema.spazio.s }}>
          <PulsanteAccesso etichetta="Attendi" fondo="marchi" onPress={nulla} inCaricamento>
            <Marchio nome="google" />
          </PulsanteAccesso>
        </View>
      </Sezione>

      <Sezione titolo="Controlli">
        <Casella etichetta="Accetto i termini." selezionata={privacy} onCambia={setPrivacy} />
        <Casella etichetta="Casella disattivata" selezionata onCambia={nulla} disattivata />
        <Interruttore
          etichetta="Promemoria"
          descrizione="Il giorno prima dell’appuntamento"
          acceso={promemoria}
          onCambia={setPromemoria}
        />
        <Interruttore
          etichetta="Interruttore disattivato"
          acceso={false}
          onCambia={nulla}
          disattivato
        />
      </Sezione>

      <Sezione titolo="Pannello dal basso">
        <Pulsante
          titolo="Apri il pannello"
          variante="secondario"
          onPress={() => setPannelloAperto(true)}
        />
        <PannelloDalBasso
          visibile={pannelloAperto}
          onChiudi={() => setPannelloAperto(false)}
          titolo="Spostare l’appuntamento?"
        >
          <Testo stile="secondario">Giovedì alle 17:30 con Luigi.</Testo>
          <Pulsante titolo="Scegli un altro orario" onPress={() => setPannelloAperto(false)} />
          <Pulsante
            titolo="Lascia com’è"
            variante="secondario"
            onPress={() => setPannelloAperto(false)}
          />
        </PannelloDalBasso>
      </Sezione>

      <Sezione titolo="Logo">
        <Logo posto="benvenuto" />
        <Logo posto="intestazioneHome" />
        <View
          style={{
            backgroundColor: tema.colori.oro,
            padding: tema.spazio.m,
            borderRadius: tema.raggio.card,
          }}
        >
          <Logo posto="cartaFedelta" variante="nero" />
        </View>
        <Logo posto="fondoHome" variante="bianco" />
      </Sezione>

      <Sezione titolo="Carta fedeltà">
        <CartaVivaDiProva />
        <CarteDiProva />
      </Sezione>

      <Sezione titolo="Icone">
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

      <Sezione titolo="Avvisi">
        <AvvisoInLinea>Il codice non è giusto. Controlla l’email e riprova.</AvvisoInLinea>
        <AvvisoInLinea tipo="informazione">Ti abbiamo mandato un codice a 6 cifre.</AvvisoInLinea>
      </Sezione>

      <Sezione titolo="Agenda">
        <AgendaDiProva />
      </Sezione>

      <Sezione titolo="Skeleton">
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
        <CardEvidenziataSkeleton />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {barbieri.map((nome) => (
            <AvatarSkeleton key={nome} />
          ))}
        </View>
      </Sezione>
    </ScrollView>
  );
}

/** La carta in ogni stato: quanti timbri servono, lo sconto e il nome arrivano dal database. */
function CarteDiProva() {
  const premio = { sconto: 20, testo: 'su un prodotto a scelta tra quelli in salone' };
  const { larghezza } = tema.cartaFedelta;
  const base = { larghezza, nome: 'Marco Rossi', numero: 482, totale: 10, premio } as const;
  const qr = (misura: number) => {
    const lato = misureCarta(misura).qr;
    return lato === null ? undefined : <QrSconto codice="ABCD2345" lato={lato} />;
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.m }}>
      <CartaFedelta {...base} timbri={8} lato="fronte" />
      <CartaFedelta {...base} timbri={8} lato="retro" />
      <CartaFedelta {...base} timbri={10} lato="fronte" />
      <CartaFedelta {...base} timbri={10} lato="retro" retro={qr(larghezza)} />
      <CartaFedelta {...base} timbri={0} lato="fronte" />
      <CartaFedelta {...base} timbri={0} totale={12} lato="retro" />
      <CartaFedelta {...base} timbri={3} totale={4} lato="fronte" />
      <CartaFedelta {...base} timbri={7} totale={12} lato="fronte" />
      <CartaFedelta {...base} timbri={5} totale={7} premio={null} lato="fronte" />
      {/* Le due larghezze estreme: pieghevole chiuso e schermo largo. */}
      <CartaFedelta
        {...base}
        larghezza={240}
        nome="Massimiliano Della Valle Di Montecorvino"
        timbri={9}
        totale={12}
        lato="fronte"
      />
      <CartaFedelta {...base} larghezza={240} timbri={0} totale={12} lato="retro" />
      <CartaFedelta {...base} larghezza={240} timbri={10} lato="retro" retro={qr(240)} />
      <CartaFedelta {...base} larghezza={155} timbri={8} lato="fronte" />
      <CartaFedelta {...base} larghezza={155} timbri={8} lato="retro" />
      <CartaFedelta
        {...base}
        larghezza={tema.cartaFedelta.larga.larghezza}
        timbri={8}
        lato="fronte"
      />
      <CartaFedelta
        {...base}
        larghezza={tema.cartaFedelta.larga.larghezza}
        timbri={10}
        lato="retro"
        retro={qr(tema.cartaFedelta.larga.larghezza)}
      />
    </View>
  );
}

const quarto = tema.agenda.quarto;

/** Blocchi in ogni stato e altezza, una pausa e l'ora attuale, come nella griglia del giorno. */
function AgendaDiProva() {
  return (
    <View style={{ gap: tema.spazio.xxs }}>
      <BloccoAgenda
        cliente="Marco Bianchi"
        orario="9:00"
        servizio="Taglio e barba"
        stato="passato"
        altezza={quarto * 3}
        etichetta="Marco Bianchi, Taglio e barba, dalle 9:00 alle 9:45, passato"
      />
      <BloccoAgenda
        cliente="Luca Ferri"
        orario="9:45"
        servizio="Barba"
        stato="nonVenuto"
        altezza={quarto}
        etichetta="Luca Ferri, Barba, dalle 9:45 alle 10:00, non venuto"
      />
      <RigaOra ora="10:12" />
      <BloccoAgenda
        cliente="Giovanni Russo"
        orario="10:00"
        servizio="Taglio"
        stato="inCorso"
        altezza={quarto * 2}
        etichetta="Giovanni Russo, Taglio, dalle 10:00 alle 10:30, in corso"
      />
      <BloccoAgenda
        cliente="Paolo Esposito"
        orario="10:30"
        servizio="Taglio e barba"
        stato="futuro"
        fisso
        altezza={quarto * 3}
        etichetta="Paolo Esposito, Taglio e barba, dalle 10:30 alle 11:15, fisso ogni settimana"
      />
      <BloccoAgenda
        cliente="Andrea Conti"
        orario="11:15"
        servizio="Colore"
        stato="futuro"
        fuoriOrario
        fisso
        altezza={quarto * 4}
        etichetta="Andrea Conti, Colore, dalle 11:15 alle 12:15, fuori orario"
      />
      <ZonaTratteggiata
        altezza={quarto * 4}
        scritta="Pausa"
        etichetta="Pausa dalle 13:00 alle 14:00"
      />
    </View>
  );
}

// Dati di esempio: nel gestionale i servizi e il loro ordine arrivano dal database.
function ElencoDiProva() {
  const [voci, setVoci] = useState([
    { id: 'taglio', nome: 'Taglio', dettaglio: '30 min · 18 €' },
    { id: 'sfumatura', nome: 'Sfumatura', dettaglio: '45 min · 22 €' },
    { id: 'barba', nome: 'Barba', dettaglio: '15 min · 10 €' },
  ]);
  return (
    <ElencoRiordinabile
      voci={voci}
      chiave={(v) => v.id}
      nome={(v) => v.nome}
      onRiordina={setVoci}
      disegna={(v) => (
        <View>
          <Testo stile="riga">{v.nome}</Testo>
          <Testo stile="secondario" cifreFisse>
            {v.dettaglio}
          </Testo>
        </View>
      )}
    />
  );
}

// Dati di esempio: nel gestionale orari, durate e prezzi arrivano dal database.
function CampiGestionaleDiProva() {
  const [apre, setApre] = useState(9 * 60);
  const [chiude, setChiude] = useState(13 * 60);
  const [durata, setDurata] = useState(45);
  const larghezzaOra = useLarghezzaRegolatore();
  const [, setPrezzo] = useState<number | null>(2250);
  const [intervallo, setIntervallo] = useState<Intervallo>({
    dal: { anno: 2026, mese: 12, giorno: 10 },
    al: { anno: 2026, mese: 12, giorno: 11 },
  });
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.s }}>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
          <CampoOra etichetta="Dalle" valore={apre} onCambia={setApre} />
        </View>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: larghezzaOra }}>
          <CampoOra etichetta="Alle" valore={chiude} onCambia={setChiude} />
        </View>
      </View>
      <CampoOra etichetta="Chiude" valore={24 * 60} onCambia={() => undefined} />
      <CampoOra
        etichetta="Fascia sbagliata"
        valore={12 * 60}
        onCambia={() => undefined}
        errore="Questa fascia si accavalla con quella delle 11:00."
      />
      <CampoDurata etichetta="Durata" valore={durata} onCambia={setDurata} />
      <CampoPrezzo etichetta="Prezzo" centesimi={2250} onCambia={setPrezzo} />
      <CampoPrezzo
        etichetta="Prezzo sbagliato"
        centesimi={null}
        onCambia={() => undefined}
        errore="Al massimo due cifre dopo la virgola, come 22,50."
      />
      <IntervalloDate
        {...intervallo}
        onCambia={setIntervallo}
        oggi={{ anno: 2026, mese: 12, giorno: 9 }}
        primo={{ anno: 2026, mese: 12, giorno: 9 }}
      />
    </>
  );
}

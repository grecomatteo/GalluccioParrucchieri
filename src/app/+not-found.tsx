// Pagina che non esiste: un indirizzo scritto male o un collegamento vecchio. Prima compariva la
// schermata di Expo Router in inglese, con "Sitemap" (report di prova 0.2.0, P6). Qui il messaggio
// nello stile dell'app e il ritorno alla Home; Google non la indicizza.
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pulsante } from '@/components/pulsante';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { metadatiNascosti } from '@/lib/navigazione/metadati';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiNascosti('Pagina non trovata');
}

export default function PaginaNonTrovata() {
  const router = useRouter();
  const margini = useSafeAreaInsets();
  return (
    <>
      <TitoloPagina titolo="Pagina non trovata" />
      {/* Fuori dal menu e senza intestazione: la zona che scorre comincia sotto la barra di stato e
          finisce sopra i tasti di sistema, come nel benvenuto (src/components/zona-sicura). */}
      <View style={{ flex: 1, backgroundColor: tema.colori.sfondo, paddingTop: margini.top }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            alignItems: 'center',
            paddingTop: tema.spazio.margineSchermata,
            paddingBottom: margini.bottom + tema.spazio.margineSchermata,
            paddingLeft: margini.left + tema.spazio.margineSchermata,
            paddingRight: margini.right + tema.spazio.margineSchermata,
          }}
        >
          <View style={{ width: '100%', maxWidth: tema.larghezza.lettura, gap: tema.spazio.l }}>
            <Titolo livello="l">Questa pagina non c’è.</Titolo>
            <Testo colore="testoSecondario">
              L’indirizzo è sbagliato, o la pagina non esiste più.
            </Testo>
            <Pulsante titolo="Torna alla Home" onPress={() => router.replace('/')} />
          </View>
        </ScrollView>
      </View>
    </>
  );
}

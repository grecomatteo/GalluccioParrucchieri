// "Chi viene?" del nuovo appuntamento (schermata 46). Un campo solo: dalla seconda lettera (dalla
// terza cifra di un telefono) i clienti che corrispondono, dell'app o senza app, con le lettere in
// oro; subito sotto il campo "Usa «Antonio Ferrante» come nome nuovo", che apre nome, cognome e telefono.
// Scelto qualcuno, resta la sua card con "Cambia": il riepilogo dice sempre per chi è.
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AzioneTesto } from '@/components/azione-testo';
import { Campo } from '@/components/campo';
import { CampoSuggerimenti } from '@/components/campo-suggerimenti';
import { Icona } from '@/components/icona';
import { Testo } from '@/components/testo';
import {
  controllaNomeNuovo,
  nomeBreve,
  nomeNuovoDa,
  pezziEvidenziati,
  rigaTrovato,
  servonoLeCifre,
  useCercaClienti,
  type NomeNuovo,
  type SceltaChi,
} from '@/lib/gestionale';
import { tema } from '@/theme';
import { useFinestraPiccola, useInColonna } from '@/theme/scala-sito';

export type { SceltaChi };

export type PropsChiViene = {
  scelta: SceltaChi | null;
  onCambia: (scelta: SceltaChi | null) => void;
  /** Dopo un tocco su "Salva": gli errori del nome nuovo si vedono anche nei campi non toccati. */
  mostraErrori: boolean;
  /** Vero mentre si guardano i risultati e non si è ancora scelto. */
  onCerca?: (cercando: boolean) => void;
};

export function ChiViene({ scelta, onCambia, mostraErrori, onCerca }: PropsChiViene) {
  const [testo, setTesto] = useState('');
  const ricerca = useCercaClienti(scelta ? '' : testo);
  const trovati = ricerca.attiva ? (ricerca.lettura.data ?? null) : null;
  const cercato = ricerca.cercato ?? '';
  const cercando = !scelta && ricerca.attiva;
  useEffect(() => onCerca?.(cercando), [cercando, onCerca]);

  if (scelta?.tipo === 'nuovo') {
    return <NomeNuovoCampi campi={scelta.campi} onCambia={onCambia} mostraErrori={mostraErrori} />;
  }
  if (scelta) {
    return (
      <CardScelta
        nome={scelta.nome}
        riga={scelta.riga}
        onCambia={() => onCambia(null)}
        testID="chi-scelto"
      />
    );
  }
  const conTelefono = servonoLeCifre(trovati ?? [], nomeBreve, cercato);
  const pulito = testo.replace(/\s+/g, ' ').trim();
  return (
    <CampoSuggerimenti
      etichetta="Chi viene"
      senzaScritta
      placeholder="Nome, cognome o telefono"
      valore={testo}
      onCambia={setTesto}
      suggerimenti={
        trovati?.map((c) => {
          const nome = nomeBreve(c);
          return {
            id: `${c.tipo}:${c.id}`,
            nome,
            pezzi: pezziEvidenziati(nome, cercato),
            sottotitolo: rigaTrovato(c, conTelefono(c)),
          };
        }) ?? null
      }
      inAttesa={ricerca.inAttesa}
      errore={ricerca.lettura.isError}
      onRiprova={() => void ricerca.lettura.refetch()}
      onScegli={(chiave) => {
        const c = trovati?.find((x) => `${x.tipo}:${x.id}` === chiave);
        if (c)
          onCambia({
            tipo: c.tipo,
            id: c.id,
            nome: nomeBreve(c),
            riga: rigaTrovato(c, conTelefono(c)),
          });
      }}
      vuoto="Nessun cliente con questo nome."
      nuovo={
        ricerca.attiva
          ? {
              titolo: `Usa «${pulito}» come nome nuovo`,
              sottotitolo: 'Non è tra i clienti: lo segni senza app',
              onPress: () => onCambia({ tipo: 'nuovo', campi: nomeNuovoDa(pulito) }),
            }
          : null
      }
    />
  );
}

function CardScelta({
  nome,
  riga,
  onCambia,
  testID,
}: {
  nome: string;
  riga: string;
  onCambia: () => void;
  testID: string;
}) {
  // Con il testo grande o su un telefono piccolo, tra la spunta e "Cambia" il nome si spezzava.
  const testoGrande = useInColonna();
  const inColonna = useFinestraPiccola() || testoGrande;
  return (
    <View
      testID={testID}
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        gap: tema.spazio.m,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.card,
        borderWidth: 1,
        borderColor: tema.colori.oro,
        backgroundColor: tema.colori.superficie,
      }}
    >
      <View
        style={{
          width: tema.misura.avatarPiccolo,
          height: tema.misura.avatarPiccolo,
          borderRadius: tema.misura.avatarPiccolo / 2,
          backgroundColor: tema.colori.oro,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icona nome="spunta" colore="suOro" peso="bold" decorativa />
      </View>
      <View
        style={{
          ...(inColonna ? { alignSelf: 'stretch' } : { flex: 1 }),
          minWidth: 0,
          gap: tema.spazio.xxs,
        }}
        accessible
        accessibilityLabel={`Per ${nome}, ${riga}`}
      >
        <Testo stile="riga">{nome}</Testo>
        <Testo stile="secondario">{riga}</Testo>
      </View>
      <AzioneTesto titolo="Cambia" etichetta={`Cambia cliente, ora ${nome}`} onPress={onCambia} />
    </View>
  );
}

function NomeNuovoCampi({
  campi,
  onCambia,
  mostraErrori,
}: {
  campi: NomeNuovo;
  onCambia: (scelta: SceltaChi | null) => void;
  mostraErrori: boolean;
}) {
  const [toccati, setToccati] = useState<Partial<Record<keyof NomeNuovo, boolean>>>({});
  const { errori } = controllaNomeNuovo(campi);
  const errore = (campo: keyof NomeNuovo) =>
    mostraErrori || toccati[campo] ? (errori[campo] ?? null) : null;
  const cambia = (campo: keyof NomeNuovo) => (valore: string) =>
    onCambia({ tipo: 'nuovo', campi: { ...campi, [campo]: valore } });
  const tocca = (campo: keyof NomeNuovo) => () => setToccati((t) => ({ ...t, [campo]: true }));
  const nome = [campi.nome.trim(), campi.cognome.trim()].filter(Boolean).join(' ');
  return (
    <View style={{ gap: tema.spazio.m }} testID="nome-nuovo">
      <CardScelta
        nome={nome || 'Nome nuovo'}
        riga="Senza app: lo segni solo con il nome"
        onCambia={() => onCambia(null)}
        testID="chi-nuovo"
      />
      <Campo
        etichetta="Nome"
        value={campi.nome}
        onChangeText={cambia('nome')}
        onBlur={tocca('nome')}
        errore={errore('nome')}
        autoCapitalize="words"
        autoComplete="off"
        maxLength={80}
      />
      <Campo
        etichetta="Cognome"
        value={campi.cognome}
        onChangeText={cambia('cognome')}
        onBlur={tocca('cognome')}
        errore={errore('cognome')}
        aiuto="Se non lo sai, basta il nome."
        autoCapitalize="words"
        autoComplete="off"
        maxLength={80}
      />
      <Campo
        etichetta="Telefono, se lo hai"
        icona="telefono"
        placeholder="Numero per richiamarlo"
        value={campi.telefono}
        onChangeText={cambia('telefono')}
        onBlur={tocca('telefono')}
        errore={errore('telefono')}
        keyboardType="phone-pad"
        autoComplete="off"
        maxLength={24}
      />
    </View>
  );
}

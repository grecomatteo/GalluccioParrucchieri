// Contatti del salone (da `impostazioni_salone`) e i collegamenti che aprono WhatsApp, il telefono,
// le mappe e Instagram. Solo `https` e `tel:`: aprono l'app se c'è, il sito se no, senza dichiarare
// gli schemi delle altre app (niente `canOpenURL`). Un contatto vuoto o non valido non compare.

export type Contatti = {
  indirizzo: string | null;
  citta: string | null;
  telefono: string | null;
  whatsapp: string | null;
  instagram: string | null;
  posizione: { latitudine: number; longitudine: number } | null;
};

export type Collegamenti = Partial<Record<'whatsapp' | 'telefono' | 'mappa' | 'instagram', string>>;

export type Piattaforma = 'ios' | 'android' | 'web' | string;

// Le stesse regole del database (migrazione 0013): qui si ricontrolla per non aprire mai un
// collegamento costruito da un valore strano.
const NUMERO = /^\+[1-9][0-9]{7,14}$/;
const INSTAGRAM = /^[A-Za-z0-9._]{1,30}$/;

function testoPulito(valore: string | null | undefined): string | null {
  const pulito = valore?.trim();
  return pulito ? pulito : null;
}

export type RigaContatti = {
  indirizzo: string | null;
  citta: string | null;
  telefono: string | null;
  whatsapp: string | null;
  instagram: string | null;
  latitudine: number | null;
  longitudine: number | null;
};

export function daRigaContatti(riga: RigaContatti): Contatti {
  const telefono = testoPulito(riga.telefono);
  const whatsapp = testoPulito(riga.whatsapp);
  const instagram = testoPulito(riga.instagram)?.replace(/^@/, '') ?? null;
  const { latitudine, longitudine } = riga;
  const posizioneValida =
    typeof latitudine === 'number' &&
    typeof longitudine === 'number' &&
    Math.abs(latitudine) <= 90 &&
    Math.abs(longitudine) <= 180;
  return {
    indirizzo: testoPulito(riga.indirizzo),
    citta: testoPulito(riga.citta),
    telefono: telefono && NUMERO.test(telefono) ? telefono : null,
    whatsapp: whatsapp && NUMERO.test(whatsapp) ? whatsapp : null,
    instagram:
      instagram && INSTAGRAM.test(instagram) && !/^\.|\.$|\.\./.test(instagram) ? instagram : null,
    posizione: posizioneValida ? { latitudine, longitudine } : null,
  };
}

/** "Via Roma 1, 00100 Roma", o solo una delle due parti; null se mancano entrambe. */
export function indirizzoCompleto(contatti: Contatti): string | null {
  const parti = [contatti.indirizzo, contatti.citta].filter(Boolean);
  return parti.length > 0 ? parti.join(', ') : null;
}

/**
 * "Indicazioni": la mappa cerca l'**indirizzo**, le coordinate servono solo se l'indirizzo manca.
 * Con le coordinate davanti, se non sono precise, Google apriva un punto qualsiasi e Mappe di
 * Apple metteva il nome del salone sopra un punto di un altro comune (report di prova 0.2.0, P2).
 */
export function collegamentoMappa(contatti: Contatti, piattaforma: Piattaforma): string | null {
  const { posizione } = contatti;
  const coordinate = posizione ? `${posizione.latitudine},${posizione.longitudine}` : null;
  const cerca = indirizzoCompleto(contatti) ?? coordinate;
  if (!cerca) return null;
  if (piattaforma === 'ios') return `https://maps.apple.com/?q=${encodeURIComponent(cerca)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cerca)}`;
}

export function collegamentiContatti(contatti: Contatti, piattaforma: Piattaforma): Collegamenti {
  const collegamenti: Collegamenti = {};
  if (contatti.whatsapp) collegamenti.whatsapp = `https://wa.me/${contatti.whatsapp.slice(1)}`;
  if (contatti.telefono) collegamenti.telefono = `tel:${contatti.telefono}`;
  const mappa = collegamentoMappa(contatti, piattaforma);
  if (mappa) collegamenti.mappa = mappa;
  if (contatti.instagram) {
    collegamenti.instagram = `https://instagram.com/${encodeURIComponent(contatti.instagram)}`;
  }
  return collegamenti;
}

/**
 * Il numero come si legge, con gli spazi: "+39 333 123 4567" per i cellulari italiani,
 * "+39 0612345678" per i fissi (la lunghezza del prefisso varia), il resto così com'è.
 * Solo per la vista: i collegamenti `tel:` usano il numero senza spazi.
 */
export function telefonoLeggibile(numero: string): string {
  const italiano = /^\+39(3\d{2})(\d{3})(\d{3,5})$/.exec(numero);
  if (italiano) return `+39 ${italiano[1]} ${italiano[2]} ${italiano[3]}`;
  if (numero.startsWith('+39')) return `+39 ${numero.slice(3)}`;
  return numero;
}

import { dataDiOggi, sopratitoloPubblico, testoSaluto } from '@/components/home/saluto';
import {
  daRigaContatti,
  datiStrutturati,
  jsonPerScript,
  metadatiHome,
  metadatiPrivati,
} from '@/lib/salone';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

describe('pagina pubblica', () => {
  it("con l'indirizzo del sito aggiunge canonico e anteprima social 1200 × 630", () => {
    const m = metadatiHome('https://galluccio.example/');
    expect(m.alternates?.canonical).toBe('https://galluccio.example/');
    expect(m.openGraph?.images).toEqual([
      expect.objectContaining({
        url: 'https://galluccio.example/anteprima-social.png',
        width: 1200,
        height: 630,
      }),
    ]);
    expect(m.twitter?.card).toBe('summary_large_image');
  });

  it('senza indirizzo, o con un indirizzo non https, niente immagine', () => {
    for (const sito of [undefined, '', 'http://galluccio.example', 'javascript:alert(1)']) {
      const m = metadatiHome(sito);
      expect(m.openGraph?.images).toBeUndefined();
      expect(m.alternates).toBeUndefined();
    }
  });

  it('le pagine personali non vanno nei motori di ricerca', () => {
    expect(metadatiPrivati.robots).toEqual({ index: false, follow: false });
  });

  it('i dati strutturati hanno solo i campi presenti', () => {
    const contatti = daRigaContatti({
      indirizzo: 'Via di Prova 1',
      citta: null,
      telefono: '+390000000000',
      whatsapp: null,
      instagram: 'salone.di.prova',
      latitudine: null,
      longitudine: null,
    });
    const dati = datiStrutturati(contatti, [
      { giorno_settimana: 2, inizio: '09:00:00', fine: '13:00:00' },
      { giorno_settimana: 9, inizio: '09:00:00', fine: '13:00:00' },
    ]);
    expect(dati).toEqual({
      '@context': 'https://schema.org',
      '@type': 'HairSalon',
      name: 'Galluccio Parrucchieri',
      address: { '@type': 'PostalAddress', streetAddress: 'Via di Prova 1', addressCountry: 'IT' },
      telephone: '+390000000000',
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: 'https://schema.org/Tuesday',
          opens: '09:00',
          closes: '13:00',
        },
      ],
      sameAs: ['https://instagram.com/salone.di.prova'],
    });
  });

  it('un testo del database non può chiudere lo script dei dati strutturati', () => {
    expect(jsonPerScript({ a: '</script><script>alert(1)</script>' })).not.toContain('</script>');
  });
});

describe('saluto', () => {
  it('usa il nome se c’è', () => {
    expect(testoSaluto('Marco')).toBe('Ciao, Marco');
    expect(testoSaluto('  ')).toBe('Ciao');
    expect(testoSaluto(null)).toBe('Ciao');
  });

  it('scrive la data nel fuso del salone e tace con un fuso sconosciuto', () => {
    expect(dataDiOggi('Europe/Rome', new Date('2026-12-09T23:30:00Z'))).toBe('Giovedì 10 dicembre');
    expect(dataDiOggi('Marte/Olympus')).toBeNull();
  });

  it('presenta il salone con la città senza CAP', () => {
    expect(sopratitoloPubblico('00100 Roma')).toBe('Barbiere a Roma');
    expect(sopratitoloPubblico(null)).toBe('Barbiere');
  });
});

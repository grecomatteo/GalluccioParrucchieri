// L'attesa della rete nella prova delle schermate: le richieste lasciate apposta senza risposta
// (stati di caricamento) non devono tenerla ferma. Prima la CI falliva per caso dopo 30 secondi.
const { EventEmitter } = require('node:events');
const { seguiRete } = require('../schermate');

const richiesta = (url) => ({ url: () => url });

function prova(opzioni) {
  const pagina = new EventEmitter();
  const inSospeso = new Set();
  let esito = 'in attesa';
  const aspettaRete = seguiRete(pagina, inSospeso, opzioni);
  const parti = () =>
    aspettaRete().then(
      () => (esito = 'ferma'),
      (e) => (esito = e.message),
    );
  return { pagina, inSospeso, parti, esito: () => esito };
}

describe('seguiRete', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('non aspetta una richiesta in sospeso', async () => {
    const { pagina, inSospeso, parti, esito } = prova();
    const appesa = richiesta('/barbieri');
    pagina.emit('request', appesa);
    inSospeso.add(appesa);
    parti();
    await jest.advanceTimersByTimeAsync(400);
    expect(esito()).toBe('in attesa');
    await jest.advanceTimersByTimeAsync(200);
    expect(esito()).toBe('ferma');
  });

  it('aspetta la risposta delle altre, poi mezzo secondo di quiete', async () => {
    const { pagina, parti, esito } = prova();
    const lenta = richiesta('/servizi');
    pagina.emit('request', lenta);
    parti();
    await jest.advanceTimersByTimeAsync(5000);
    expect(esito()).toBe('in attesa');
    pagina.emit('requestfinished', lenta);
    await jest.advanceTimersByTimeAsync(400);
    expect(esito()).toBe('in attesa');
    await jest.advanceTimersByTimeAsync(200);
    expect(esito()).toBe('ferma');
  });

  it('se una richiesta vera non risponde mai, fallisce e dice quale', async () => {
    const { pagina, parti, esito } = prova();
    pagina.emit('request', richiesta('/persa'));
    parti();
    await jest.advanceTimersByTimeAsync(31000);
    expect(esito()).toMatch(/rete mai ferma in 30 secondi: \/persa/);
  });

  it('in caricamento aspetta che la prima lettura dell’app parta, anche dopo un silenzio', async () => {
    const { pagina, inSospeso, parti, esito } = prova({ caricamento: true });
    parti();
    await jest.advanceTimersByTimeAsync(3000);
    expect(esito()).toBe('in attesa');
    const appesa = richiesta('/barbieri');
    pagina.emit('request', appesa);
    inSospeso.add(appesa);
    await jest.advanceTimersByTimeAsync(600);
    expect(esito()).toBe('ferma');
  });

  it('in caricamento, se nessuna richiesta resta in sospeso, fallisce', async () => {
    const { parti, esito } = prova({ caricamento: true });
    parti();
    await jest.advanceTimersByTimeAsync(31000);
    expect(esito()).toMatch(/nessuna richiesta in attesa/);
  });
});

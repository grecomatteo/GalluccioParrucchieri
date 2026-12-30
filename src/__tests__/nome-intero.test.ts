import { nomeIntero } from '@/lib/nome-intero';

describe('nomeIntero', () => {
  it('lega l’iniziale al nome', () => {
    expect(nomeIntero('Luigi G.')).toBe('Luigi\u00a0G.');
    expect(nomeIntero('Anna Maria D.')).toBe('Anna Maria\u00a0D.');
  });

  it('lascia stare gli altri nomi, che devono poter andare a capo', () => {
    for (const nome of ['Luigi', 'Massimiliano Buonanotte', 'Luigi G', '']) {
      expect(nomeIntero(nome)).toBe(nome);
    }
  });
});

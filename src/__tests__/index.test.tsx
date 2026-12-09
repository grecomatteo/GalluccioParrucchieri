import { render, screen } from '@testing-library/react-native';

import Index from '@/app/index';

describe('Index', () => {
  it('mostra il nome del salone come intestazione', async () => {
    await render(<Index />);

    expect(screen.getByRole('header', { name: 'Galluccio Parrucchieri' })).toBeOnTheScreen();
  });
});

// Sul sito niente notifiche push (T2-03): niente da ricordare, e la spiegazione non si mostra.
export const memoriaNotifiche = {
  spiegazioneVista: () => true,
  ricordaSpiegazioneVista: () => undefined,
  token: (): string | null => null,
  ricordaToken: (_token: string | null) => undefined,
  tokenDaTogliere: (): string | null => null,
  ricordaTokenDaTogliere: (_token: string | null) => undefined,
};

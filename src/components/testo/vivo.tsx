// Una scritta che cambia, o che compare al posto di un caricamento, letta dallo screen reader
// senza doverla cercare: su Android e sul sito con la zona viva, su iPhone con l'annuncio.
import { useAnnuncioSuIphone } from '@/components/accessibilita/annuncio';
import { Testo, type PropsTesto } from '@/components/testo';

type Props = Omit<PropsTesto, 'children' | 'accessibilityLiveRegion'> & {
  children: string;
  /** Fa già parte della schermata quando si apre (un conteggio): si legge solo se cambia. */
  soloSeCambia?: boolean;
};

export function TestoVivo({ children, soloSeCambia = false, ...props }: Props) {
  useAnnuncioSuIphone(children, { appenaCompare: !soloSeCambia });
  return (
    <Testo {...props} accessibilityLiveRegion="polite">
      {children}
    </Testo>
  );
}

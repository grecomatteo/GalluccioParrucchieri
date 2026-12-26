// Icone Phosphor, solo quelle usate dall'app. Ogni icona si importa dal suo file: l'import dal
// pacchetto intero porterebbe nell'app e nel sito tutte le 1.500 icone in tutti i pesi.
// Per aggiungerne una: import qui sotto e una voce in `icone`, con un nome che dice il ruolo.
import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { CakeIcon } from 'phosphor-react-native/src/icons/Cake';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CalendarPlusIcon } from 'phosphor-react-native/src/icons/CalendarPlus';
import { CardsIcon } from 'phosphor-react-native/src/icons/Cards';
import { CameraIcon } from 'phosphor-react-native/src/icons/Camera';
import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { CaretUpIcon } from 'phosphor-react-native/src/icons/CaretUp';
import { ChartBarIcon } from 'phosphor-react-native/src/icons/ChartBar';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { DotsSixVerticalIcon } from 'phosphor-react-native/src/icons/DotsSixVertical';
import { CurrencyEurIcon } from 'phosphor-react-native/src/icons/CurrencyEur';
import { ConfettiIcon } from 'phosphor-react-native/src/icons/Confetti';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { EggIcon } from 'phosphor-react-native/src/icons/Egg';
import { EnvelopeSimpleIcon } from 'phosphor-react-native/src/icons/EnvelopeSimple';
import { EyeIcon } from 'phosphor-react-native/src/icons/Eye';
import { EyeSlashIcon } from 'phosphor-react-native/src/icons/EyeSlash';
import { FileTextIcon } from 'phosphor-react-native/src/icons/FileText';
import { GiftIcon } from 'phosphor-react-native/src/icons/Gift';
import { HouseIcon } from 'phosphor-react-native/src/icons/House';
import { ImageIcon } from 'phosphor-react-native/src/icons/Image';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { LightningIcon } from 'phosphor-react-native/src/icons/Lightning';
import { LockSimpleIcon } from 'phosphor-react-native/src/icons/LockSimple';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { MapPinIcon } from 'phosphor-react-native/src/icons/MapPin';
import { MegaphoneSimpleIcon } from 'phosphor-react-native/src/icons/MegaphoneSimple';
import { MinusIcon } from 'phosphor-react-native/src/icons/Minus';
import { NavigationArrowIcon } from 'phosphor-react-native/src/icons/NavigationArrow';
import { PhoneIcon } from 'phosphor-react-native/src/icons/Phone';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { QrCodeIcon } from 'phosphor-react-native/src/icons/QrCode';
import { ScissorsIcon } from 'phosphor-react-native/src/icons/Scissors';
import { ShieldCheckIcon } from 'phosphor-react-native/src/icons/ShieldCheck';
import { ShoppingBagIcon } from 'phosphor-react-native/src/icons/ShoppingBag';
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut';
import { SlidersHorizontalIcon } from 'phosphor-react-native/src/icons/SlidersHorizontal';
import { StorefrontIcon } from 'phosphor-react-native/src/icons/Storefront';
import { TrashIcon } from 'phosphor-react-native/src/icons/Trash';
import { UserIcon } from 'phosphor-react-native/src/icons/User';
import { UsersIcon } from 'phosphor-react-native/src/icons/Users';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { altezzaRiga, tema, type NomeColore, type NomeStile } from '@/theme';
import { useScalaTesto } from '@/theme/scala-sito';

export const icone = {
  home: HouseIcon,
  prenota: CalendarPlusIcon,
  carta: CardsIcon,
  profilo: UserIcon,
  campanella: BellIcon,
  telefono: PhoneIcon,
  mappa: MapPinIcon,
  indicazioni: NavigationArrowIcon,
  forbici: ScissorsIcon,
  email: EnvelopeSimpleIcon,
  avanti: CaretRightIcon,
  indietro: CaretLeftIcon,
  chiudi: XIcon,
  mostra: EyeIcon,
  nascondi: EyeSlashIcon,
  spunta: CheckIcon,
  errore: WarningCircleIcon,
  informazione: InfoIcon,
  immagine: ImageIcon,
  lucchetto: LockSimpleIcon,
  data: CalendarBlankIcon,
  scarica: DownloadSimpleIcon,
  documento: FileTextIcon,
  esci: SignOutIcon,
  elimina: TrashIcon,
  orario: ClockIcon,
  primoPosto: LightningIcon,
  chiunque: UsersIcon,
  clienti: UsersIcon,
  sincronizza: ArrowsClockwiseIcon,
  grafico: ChartBarIcon,
  avvisi: MegaphoneSimpleIcon,
  scudo: ShieldCheckIcon,
  vetrina: ShoppingBagIcon,
  regole: SlidersHorizontalIcon,
  salone: StorefrontIcon,
  su: CaretUpIcon,
  giu: CaretDownIcon,
  trascina: DotsSixVerticalIcon,
  meno: MinusIcon,
  piu: PlusIcon,
  prezzo: CurrencyEurIcon,
  fotocamera: CameraIcon,
  qr: QrCodeIcon,
  cerca: MagnifyingGlassIcon,
  compleanno: CakeIcon,
  onomastico: ConfettiIcon,
  regalo: GiftIcon,
  pasqua: EggIcon,
} as const;

export type NomeIcona = keyof typeof icone;

const misure = {
  riga: tema.misura.icona,
  menu: tema.misura.iconaMenu,
  tessera: tema.misura.iconaTessera,
  /** Dentro un blocco dell'agenda, alta come il suo testo. */
  blocco: tema.agenda.icona,
} as const;

type Base = {
  nome: NomeIcona;
  /** `regular` di base, `bold` nei pulsanti piccoli, `fill` per la voce attiva e le icone grandi. */
  peso?: 'regular' | 'bold' | 'fill';
  misura?: keyof typeof misure;
  colore?: NomeColore;
  style?: StyleProp<ViewStyle>;
};

/**
 * Un'icona senza scritta accanto ha sempre un nome per lo screen reader (`etichetta`).
 * Se accanto c'è già la scritta, è decorativa e lo screen reader la salta.
 */
export type PropsIcona = Base & ({ etichetta: string } | { decorativa: true });

export function Icona({
  nome,
  peso = 'regular',
  misura = 'riga',
  colore = 'testo',
  style,
  ...resto
}: PropsIcona) {
  const Disegno = icone[nome];
  const etichetta = 'etichetta' in resto ? resto.etichetta : undefined;
  return (
    <View
      style={style}
      accessible={etichetta !== undefined}
      accessibilityRole={etichetta !== undefined ? 'image' : undefined}
      accessibilityLabel={etichetta}
      aria-hidden={etichetta === undefined}
      importantForAccessibility={etichetta === undefined ? 'no-hide-descendants' : 'yes'}
      accessibilityElementsHidden={etichetta === undefined}
      testID={`icona-${nome}`}
    >
      <Disegno size={misure[misura]} weight={peso} color={tema.colori[colore]} />
    </View>
  );
}

/**
 * L'icona davanti a un testo che può andare a capo: resta al centro della prima riga, anche con il
 * testo ingrandito. `accanto` è lo stile di quel testo. Allineata solo in alto starebbe più in basso o
 * più in alto delle lettere, perché icona e riga non sono alte uguali.
 */
export function IconaPrimaRiga({ accanto, style, ...props }: PropsIcona & { accanto: NomeStile }) {
  const riga = altezzaRiga(accanto) * useScalaTesto();
  return <Icona {...props} style={[{ height: riga, justifyContent: 'center' }, style]} />;
}

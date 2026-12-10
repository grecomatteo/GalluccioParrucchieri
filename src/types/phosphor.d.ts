// Le icone di phosphor-react-native si importano dai sorgenti, uno per icona (vedi src/components/icona/),
// quindi TypeScript controlla anche il codice del pacchetto. Quel codice passa `className` all'Svg,
// che react-native-svg usa sul sito ma non dichiara nei tipi: lo si dichiara qui.
import 'react-native-svg';

declare module 'react-native-svg' {
  interface SvgProps {
    className?: string;
  }
}

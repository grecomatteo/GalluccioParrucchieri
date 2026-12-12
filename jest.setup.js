/* global jest */
// Impostazioni comuni dei test (vedi docs/guida/design-system.md, "Test dei componenti").
require('react-native-gesture-handler/jestSetup');

// Gli stili animati di Reanimated si aggiornano nei test (con i timer finti di Jest).
require('react-native-reanimated').setUpTests();

// Gesture Handler, appena carica Reanimated, chiede a Worklets il motore dell'interfaccia: nei test
// non c'è e la richiesta fallirebbe a test finito. Lì non serve, quindi si restituisce un segnaposto.
jest.mock('react-native-worklets', () => ({
  ...jest.requireActual('react-native-worklets'),
  getUIRuntimeHolder: () => ({}),
}));

// La tastiera nei test non c'è: si usa il finto modulo fornito dalla libreria.
jest.mock('react-native-keyboard-controller', () =>
  require('react-native-keyboard-controller/jest'),
);

// Le notifiche native nei test non ci sono: il layout di base imposta il gestore appena caricato.
// I test delle notifiche (src/__tests__/notifiche/) usano finti più completi, dichiarati lì.
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  useLastNotificationResponse: jest.fn(() => undefined),
  clearLastNotificationResponse: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  dismissAllNotificationsAsync: jest.fn(() => Promise.resolve()),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'undetermined' })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'denied' })),
  getExpoPushTokenAsync: jest.fn(() => Promise.reject(new Error('niente notifiche nei test'))),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
}));

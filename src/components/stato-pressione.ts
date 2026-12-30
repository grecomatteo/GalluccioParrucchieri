import type { PressableStateCallbackType } from 'react-native';

/**
 * Lo stato di un `Pressable` nella funzione di `style`. Sul sito dice anche se il mouse è sopra; sul
 * telefono `hovered` non arriva mai. Cosa cambia sotto il mouse è in DESIGN.md, "Mouse e tastiera".
 */
export type StatoPressione = PressableStateCallbackType & { hovered?: boolean };

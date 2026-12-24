import { useEffect, useRef } from 'react';

/**
 * Calls `close` with the pressed element. Menus need this besides `onBlur`:
 * Safari does not focus a pressed button, so a blur there says nothing about
 * where the press landed.
 */
export function useOutsidePress(close: (pressed: Node) => void) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node) latest.current(event.target);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, []);
}

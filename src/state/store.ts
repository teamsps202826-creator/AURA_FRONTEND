/*
 * ~40-line store built on useSyncExternalStore. A state library would be the
 * third-largest thing in the bundle for what this app actually needs, and §24
 * asks for a small entry chunk.
 */

import { useRef, useSyncExternalStore } from 'react';

export function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();

  const get = () => state;

  const set = (patch: Partial<T> | ((prev: T) => Partial<T>)) => {
    const next = typeof patch === 'function' ? patch(state) : patch;
    let changed = false;
    for (const k in next) {
      if (!Object.is(state[k], next[k as keyof T])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    state = { ...state, ...next };
    listeners.forEach((l) => l());
  };

  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  };

  function useSelector<S>(selector: (s: T) => S): S {
    // getSnapshot must return a stable reference for unchanged state, or
    // useSyncExternalStore re-renders forever. Selectors that build an object
    // (`s => ({ a, b })`) would do exactly that, so the result is memoised
    // against state identity — which only changes inside `set`.
    const cache = useRef<{ state: T; value: S } | null>(null);

    const snapshot = () => {
      if (cache.current && Object.is(cache.current.state, state)) return cache.current.value;
      const value = selector(state);
      cache.current = { state, value };
      return value;
    };

    return useSyncExternalStore(subscribe, snapshot, snapshot);
  }

  return { get, set, subscribe, useSelector };
}

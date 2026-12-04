import AsyncStorage from '@react-native-async-storage/async-storage';

/** True during Expo static web SSR (Node has no `window`). */
export function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function webLocalStorage(): Storage | null {
  if (!isBrowser()) return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Supabase auth storage that no-ops during SSR so createClient() does not crash
 * when Expo pre-renders routes on the server.
 * Web uses synchronous localStorage so the Google OAuth PKCE verifier survives redirect.
 */
export const supabaseAuthStorage = {
  getItem: async (key: string): Promise<string | null> => {
    const web = webLocalStorage();
    if (web) return web.getItem(key);
    if (!isBrowser()) return null;
    return AsyncStorage.getItem(key);
  },
  setItem: async (key: string, value: string): Promise<void> => {
    const web = webLocalStorage();
    if (web) {
      web.setItem(key, value);
      return;
    }
    if (!isBrowser()) return;
    await AsyncStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    const web = webLocalStorage();
    if (web) {
      web.removeItem(key);
      return;
    }
    if (!isBrowser()) return;
    await AsyncStorage.removeItem(key);
  },
};

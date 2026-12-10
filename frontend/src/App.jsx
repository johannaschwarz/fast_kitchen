import { ThemeProvider, createTheme } from '@mui/material/styles';
import { deDE } from '@mui/material/locale';
import Cookies from 'js-cookie';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { API_BASE, gateFetch } from './Config';
import { AuthContext, InitialDataContext, ThemeModeContext } from './contexts.js';

// The server passes the request's cookies; in the browser js-cookie reads them.
const readCookie = (cookies, name) => (cookies ? cookies[name] : Cookies.get(name));

const AuthContextProvider = ({ children, cookies, initialGate }) => {
  const [loggedIn, setLoggedIn] = useState(readCookie(cookies, 'token') !== undefined);
  const [user, setUser] = useState(readCookie(cookies, 'user') ?? null);
  const [token, setToken] = useState(readCookie(cookies, 'token') ?? null);
  const [isAdmin, setIsAdmin] = useState(readCookie(cookies, 'isAdmin') === 'true');
  // true or false when the server already checked the gate cookie, null otherwise.
  const [gateUnlocked, setGateUnlocked] = useState(initialGate === true);
  const [gateChecking, setGateChecking] = useState(typeof initialGate !== 'boolean');

  useEffect(() => {
    if (typeof initialGate === 'boolean') return;
    let active = true;
    gateFetch(API_BASE + 'gate/verify')
      .then((response) => {
        if (active) setGateUnlocked(response.ok);
      })
      .catch(() => {
        if (active) setGateUnlocked(false);
      })
      .finally(() => {
        if (active) setGateChecking(false);
      });

    return () => {
      active = false;
    };
  }, [initialGate]);

  useEffect(() => {
    const handleUnauthorized = () => setGateUnlocked(false);

    window.addEventListener('gate:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('gate:unauthorized', handleUnauthorized);
  }, []);

  useEffect(() => {
    if (token)
      Cookies.set('token', token);
    else
      Cookies.remove('token');
  }, [token]);

  useEffect(() => {
    if (user)
      Cookies.set('user', user);
    else
      Cookies.remove('user');
  }, [user]);

  useEffect(() => {
    if (!loggedIn) {
      Cookies.remove('token');
      Cookies.remove('user');
    }
  }, [loggedIn]);

  useEffect(() => {
    if (isAdmin)
      Cookies.set('isAdmin', isAdmin);
    else
      Cookies.remove('isAdmin');
  }, [isAdmin]);

  const logout = () => {
    setLoggedIn(false);
    setUser(null);
    setToken(null);
    setIsAdmin(false);
  }

  return (
    <AuthContext.Provider value={{
      loggedIn, user, token, isAdmin, setLoggedIn, setUser, setToken, setIsAdmin, logout,
      gateUnlocked, gateChecking, setGateUnlocked,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

// The theme is an external store: the stored choice, or else the system setting.
const themeListeners = new Set();
const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

const storedThemeMode = () => {
  const saved = window.localStorage.getItem('theme-mode');
  if (saved === 'light' || saved === 'dark') return saved;
  return darkQuery()?.matches ? 'dark' : 'light';
};

const subscribeThemeMode = (listener) => {
  themeListeners.add(listener);
  darkQuery()?.addEventListener('change', listener);
  return () => {
    themeListeners.delete(listener);
    darkQuery()?.removeEventListener('change', listener);
  };
};

// While hydrating, React uses the server's mode so the HTML matches, then
// switches to the stored one on its own.
const ThemeModeProvider = ({ children, initialMode }) => {
  const mode = useSyncExternalStore(subscribeThemeMode, storedThemeMode, () => initialMode ?? 'light');

  useEffect(() => {
    // Tells the server which mode to render next time.
    document.cookie = `theme-mode=${mode}; path=/; max-age=31536000; samesite=lax`;
  }, [mode]);

  const theme = createTheme({
    palette: {
      mode,
    },
  }, deDE);
  const toggleThemeMode = () => {
    window.localStorage.setItem('theme-mode', mode === 'light' ? 'dark' : 'light');
    themeListeners.forEach((listener) => listener());
  };
  return (
    <ThemeModeContext.Provider value={{ mode, toggleThemeMode }}>
      <ThemeProvider theme={theme}>{children}</ThemeProvider>
    </ThemeModeContext.Provider>
  );
};

export function AppProviders({ children, initialData = {}, cookies }) {
  return (
    <InitialDataContext.Provider value={initialData}>
      <ThemeModeProvider initialMode={initialData.theme}>
        <AuthContextProvider cookies={cookies} initialGate={initialData.gate}>
          {children}
        </AuthContextProvider>
      </ThemeModeProvider>
    </InitialDataContext.Provider>
  );
}

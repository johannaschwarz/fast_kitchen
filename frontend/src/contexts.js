import { createContext } from 'react';

export const AuthContext = createContext();

export const ThemeModeContext = createContext({ mode: 'light', toggleThemeMode: () => { } });

// Data the server already fetched for the first page view (see entry-server.jsx).
export const InitialDataContext = createContext({});

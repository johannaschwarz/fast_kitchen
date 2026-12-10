import ReactDOM from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router-dom';
import { AppProviders } from './App.jsx';
import { routes } from './routes.jsx';
import './index.css';

const router = createBrowserRouter(routes);
const root = document.getElementById('root');
const initialData = document.getElementById('initial-data');

if (initialData) {
  // Server-rendered page: take over the existing HTML.
  ReactDOM.hydrateRoot(root,
    <AppProviders initialData={JSON.parse(initialData.textContent)}>
      <RouterProvider router={router} />
    </AppProviders>
  );
} else {
  // `npm run dev` and any page the server could not render.
  ReactDOM.createRoot(root).render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}

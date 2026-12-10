import { renderToString } from 'react-dom/server';
import {
  StaticRouterProvider,
  createStaticHandler,
  createStaticRouter,
} from 'react-router-dom';
import { AppProviders } from './App.jsx';
import { routes } from './routes.jsx';
import { parseRecipeListParams, recipeListPath } from './recipeListParams.js';

const handler = createStaticHandler(routes);
const RECIPE_PATH = /^\/recipe\/(\d+)$/;

/**
 * Fetch what the first view of `url` shows. `api(path)` calls the API with the
 * visitor's gate cookie and resolves to `{ status, data }`, or null when the
 * API could not be reached.
 */
export async function loadInitialData(url, api, theme) {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  const recipeMatch = pathname.match(RECIPE_PATH);

  const [gateResponse, previewResponse] = await Promise.all([
    api('gate/verify'),
    // Public: title and description for link previews, even behind the gate.
    recipeMatch ? api('recipe/preview/' + recipeMatch[1]) : null,
  ]);

  const data = {
    theme,
    // null leaves the gate check to the browser, as before server rendering.
    gate: gateResponse?.status === 200 ? true : gateResponse?.status === 401 ? false : null,
  };
  const preview = previewResponse?.status === 200 ? previewResponse.data : null;

  if (data.gate && recipeMatch) {
    const recipe = await api('recipe/specific/' + recipeMatch[1]);
    if (recipe?.status === 200) data.recipe = recipe.data;
  } else if (data.gate && pathname === '/') {
    const path = recipeListPath(parseRecipeListParams(searchParams));
    const [recipes, categories] = await Promise.all([api(path), api('category/all')]);
    if (recipes?.status === 200) data.recipes = { path, recipes: recipes.data };
    if (categories?.status === 200) data.categories = categories.data;
  }

  return { data, preview };
}

/** Render `url` to HTML; resolves to `{ html, status }`. */
export async function render(url, initialData, cookies) {
  const context = await handler.query(new Request(new URL(url, 'http://localhost')));
  if (context instanceof Response) {
    return { html: '', status: context.status };
  }
  const router = createStaticRouter(handler.dataRoutes, context);
  const html = renderToString(
    <AppProviders initialData={initialData} cookies={cookies}>
      <StaticRouterProvider router={router} context={context} hydrate={false} />
    </AppProviders>
  );
  return { html, status: context.statusCode };
}

// Keep these values aligned with CategoryEnum and the sorting enums in the backend.
export const recipeCategories = [
  'Hauptgericht', 'Beilage', 'Brot', 'Sauce', 'Vegetarisch',
  'Vegan', 'Getränk', 'Gebäck', 'Asia',
];
const sortFields = ['Clicks', 'RecipeID', 'Title', 'CookingTime'];
const sortOrders = ['ASC', 'DESC'];

export function parseRecipeListParams(params) {
  const sortBy = params.get('sort_by');
  const order = params.get('sort_order');
  return {
    filters: [...new Set(params.getAll('categories'))]
      .filter((category) => recipeCategories.includes(category)),
    search: params.get('search') || '',
    sortByOption: sortFields.includes(sortBy) ? sortBy : 'Clicks',
    sortOrder: sortOrders.includes(order) ? order : 'DESC',
  };
}

// API path for a gallery listing; shared by the page and server rendering.
export function recipeListPath({ filters, search, sortByOption, sortOrder }) {
  const params = new URLSearchParams();
  params.append('sort_by', sortByOption);
  params.append('sort_order', sortOrder);
  filters.forEach((filter) => params.append('categories', filter));
  if (search) {
    params.append('search', search);
  }
  const filtered = filters.length > 0 || search.length > 0;
  return (filtered ? 'recipe/filtered?' : 'recipe/all?') + params;
}

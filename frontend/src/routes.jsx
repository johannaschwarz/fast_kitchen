import GateLayout from './GateLayout.jsx';
import LegalNotice from './LegalNotice.jsx';
import Login from './Login.jsx';
import Main from './Main.jsx';
import PrivacyPolicy from './PrivacyPolicy.jsx';
import RecipePage from './Recipe.jsx';
import RecipeEditor from './RecipeEditor.jsx';
import Registration from './Registration.jsx';

// Shared by the browser router (index.jsx) and server rendering (entry-server.jsx).
export const routes = [
  {
    element: <GateLayout />,
    children: [
      {
        path: "/",
        element: <Main />,
      },
      {
        path: "/recipe/:recipeId",
        element: <RecipePage />
      },
      {
        path: "/create",
        element: <RecipeEditor />
      },
      {
        path: "/edit/:recipeId",
        element: <RecipeEditor />
      },
      {
        path: "/login",
        element: <Login />
      },
      {
        path: "/register",
        element: <Registration />
      }
    ]
  },
  {
    path: "/legalnotice",
    element: <LegalNotice />
  },
  {
    path: "/privacy",
    element: <PrivacyPolicy />
  }
];

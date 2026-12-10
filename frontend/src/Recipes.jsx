// Recipes.js
import React, { useContext, useEffect, useState } from 'react';
import { ThreeDots } from 'react-loader-spinner';
import { Link } from "react-router-dom";
import { API_BASE, gateFetch } from './Config';
import RecipeCard from './RecipeCard';
import { InitialDataContext } from './contexts.js';
import { recipeListPath } from './recipeListParams.js';
import './Recipes.css';

function Recipes({ filters, search, sortByOption, sortOrder }) {
    const path = recipeListPath({ filters, search, sortByOption, sortOrder });
    const initialData = useContext(InitialDataContext);
    const [result, setResult] = useState(() => (
        initialData.recipes?.path === path ? initialData.recipes : { path: null, recipes: null }
    ));
    const recipes = result.path === path ? result.recipes : null;

    useEffect(() => {
        if (result.path === path) {
            return;
        }
        let ignore = false;

        gateFetch(API_BASE + path)
            .then((response) => response.json())
            .then((data) => {
                if (!ignore) setResult({ path, recipes: data });
            })
            .catch((error) => {
                if (!ignore) console.error('Error fetching recipes:', error);
            });

        return () => { ignore = true; };
    }, [path, result.path]);

    return (
        <div>
            <section id="recipes">
                {recipes != null && recipes.length > 0 && recipes.map((recipe, index) => (
                    <Link key={index} to={'recipe/' + recipe.id_}><RecipeCard recipe={recipe} /></Link>
                ))}
            </section>

            {recipes != null && recipes.length === 0 && <div>
                <p>{filters?.length > 0 || search ? "Keine passenden Rezepte gefunden. " : "Es gibt noch keine Rezepte. "}<Link className='link' to="/create">Erstelle das erste Rezept</Link>!</p>
            </div>}

            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
            }}>
                <ThreeDots
                    visible={recipes == null}
                    height="80"
                    width="80"
                    color="var(--dark-green)"
                    radius="9"
                    ariaLabel="Rezepte werden geladen"
                    wrapperStyle={{}}
                    wrapperClass="" />
            </div>
        </div>
    );
}

export default Recipes;

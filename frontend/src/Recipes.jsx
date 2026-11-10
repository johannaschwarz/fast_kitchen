// Recipes.js
import React, { useEffect, useState } from 'react';
import { ThreeDots } from 'react-loader-spinner';
import { Link } from "react-router-dom";
import { API_BASE, gateFetch } from './Config';
import RecipeCard from './RecipeCard';
import './Recipes.css';

import { ArrowDownward, ArrowUpward } from '@mui/icons-material';
import { ToggleButton } from '@mui/material';
import FormControl from '@mui/material/FormControl';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';

const SORT_LABELS = {
    Clicks: 'Aufrufe',
    RecipeID: 'Datum',
    Title: 'Titel',
    CookingTime: 'Zeit',
};

function Recipes({ filters, search, sortByOption, sortOrder, setSortByOption, setSortOrder }) {
    const [result, setResult] = useState({ key: null, recipes: null });
    const queryKey = JSON.stringify([filters, search, sortByOption, sortOrder]);
    const recipes = result.key === queryKey ? result.recipes : null;

    const handleSortByChange = (e) => {
        setSortByOption(e.target.value);
    };

    const toggleSortOrder = () => {
        setSortOrder(sortOrder === 'ASC' ? 'DESC' : 'ASC');
    }

    useEffect(() => {
        let ignore = false;
        const params = new URLSearchParams();
        params.append("sort_by", sortByOption);
        params.append("sort_order", sortOrder);
        const filtered = (filters != null && filters.length > 0) || (search != null && search.length > 0);
        if (filters != null && filters.length > 0) {
            filters.forEach((filter) => params.append("categories", filter));
        }
        if (search != null && search.length > 0) {
            params.append("search", search);
        }

        gateFetch(API_BASE + (filtered ? 'recipe/filtered?' : 'recipe/all?') + params)
            .then((response) => response.json())
            .then((data) => {
                if (!ignore) setResult({ key: queryKey, recipes: data });
            })
            .catch((error) => {
                if (!ignore) console.error('Error fetching recipes:', error);
            });

        return () => { ignore = true; };
    }, [filters, search, sortByOption, sortOrder, queryKey]);

    return (
        <div>
            <Stack
                className='sort-controls'
                direction="row"
                spacing={2}
                sx={{
                    justifyContent: "flex-end",
                    alignItems: "center",
                }}>
                <FormControl className="sort-select" size="small">
                    <Select
                        id="sort-select"
                        value={sortByOption}
                        onChange={handleSortByChange}
                        aria-label="Sortierung"
                        renderValue={(value) => (
                            <span className="sort-value">
                                <span className="sort-caption">Sortieren</span>
                                {SORT_LABELS[value] ?? value}
                            </span>
                        )}
                        MenuProps={{ classes: { paper: 'sort-menu-paper' } }}
                    >
                        <MenuItem value={"Clicks"}>Aufrufe</MenuItem>
                        <MenuItem value={"RecipeID"}>Datum</MenuItem>
                        <MenuItem value={"Title"}>Titel</MenuItem>
                        <MenuItem value={"CookingTime"}>Zeit</MenuItem>
                    </Select>
                </FormControl>
                <ToggleButton aria-label={sortOrder === 'ASC' ? 'Absteigend sortieren' : 'Aufsteigend sortieren'} value="ASC" onClick={toggleSortOrder} size="small">
                    {sortOrder === 'ASC' ? <ArrowDownward /> : <ArrowUpward />}
                </ToggleButton>

            </Stack>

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

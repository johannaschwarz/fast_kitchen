// Filters.js
import React, { useContext, useEffect, useState } from 'react';
import { ArrowDownward, ArrowUpward, KeyboardArrowDown } from '@mui/icons-material';
import { ToggleButton } from '@mui/material';
import FormControl from '@mui/material/FormControl';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import { API_BASE, gateFetch } from './Config';
import Filter from './Filter';
import { InitialDataContext } from './contexts.js';
import { recipeCategories } from './recipeListParams.js';

const defaultFilters = ['Vegan', 'Vegetarisch'];
const withCategories = (categories) => [...new Set([...defaultFilters, ...categories])]
    .filter((category) => recipeCategories.includes(category));

const SORT_LABELS = {
    Clicks: 'Aufrufe',
    RecipeID: 'Datum',
    Title: 'Titel',
    CookingTime: 'Zeit',
};

function Filters({
    activeFilters,
    setFilter,
    sortByOption,
    sortOrder,
    setSortByOption,
    setSortOrder,
}) {
    const initialData = useContext(InitialDataContext);
    const [filters, setFilters] = useState(() => (
        initialData.categories ? withCategories(initialData.categories) : defaultFilters
    ));

    useEffect(() => {
        if (initialData.categories) return;
        gateFetch(API_BASE + 'category/all')
            .then((response) => response.json())
            .then((categories) => setFilters(withCategories(categories)))
            .catch((err) => {
                console.log(err.message);
            });
    }, [initialData.categories]);

    const handleSortByChange = (event) => {
        setSortByOption(event.target.value);
    };

    const toggleSortOrder = () => {
        setSortOrder(sortOrder === 'ASC' ? 'DESC' : 'ASC');
    };

    return (
        <div className="filters">
            <div className="filter-list">
                {filters.map((filter, index) => (
                    <Filter key={index} label={filter} active={activeFilters.includes(filter)} setFilter={setFilter} />
                ))}
            </div>
            <Stack
                className="sort-controls"
                direction="row"
                spacing={1.5}
                sx={{ alignItems: 'center', flexShrink: 0 }}
            >
                <FormControl className="sort-select" size="small">
                    <Select
                        id="sort-select"
                        value={sortByOption}
                        onChange={handleSortByChange}
                        aria-label="Sortierung"
                        IconComponent={() => null}
                        renderValue={(value) => (
                            <span className="sort-value">
                                {SORT_LABELS[value] ?? value}
                                <KeyboardArrowDown className="sort-chevron" />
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
                <ToggleButton
                    aria-label={sortOrder === 'ASC' ? 'Absteigend sortieren' : 'Aufsteigend sortieren'}
                    value="ASC"
                    onClick={toggleSortOrder}
                    size="small"
                >
                    {sortOrder === 'ASC' ? <ArrowDownward /> : <ArrowUpward />}
                </ToggleButton>
            </Stack>
        </div>
    );
}

export default Filters;

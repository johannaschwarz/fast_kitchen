// Header.js
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import SearchIcon from '@mui/icons-material/Search';
import { Autocomplete, TextField } from '@mui/material';
import InputAdornment from '@mui/material/InputAdornment';
import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { API_BASE, gateFetch } from './Config';
import { AuthContext, ThemeModeContext } from './contexts.js';

function Header({ searchInput = '', setSearchInput, showSearch = true }) {
    const { loggedIn, gateUnlocked } = useContext(AuthContext);
    const [search, setSearch] = useState('');
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const { mode, toggleThemeMode } = useContext(ThemeModeContext);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', mode);
    }, [mode]);

    useEffect(() => {
        if (setSearchInput !== undefined) {
            return
        }

        let params = new URLSearchParams()

        if (search != null && search.length > 0) {
            params.append("search", search)
        } else {
            return
        }

        // Limit the number of results to 10
        params.append("limit", 10)

        gateFetch(API_BASE + 'recipe/filtered?' + new URLSearchParams(params))
            .then((response) => response.json())
            .then((data) => {
                setResults(data)
                setLoading(false)
            })
            .catch((err) => {
                console.log(err.message)
                setLoading(false)
            });

    }, [search, setSearchInput]);

    const inputProps = {
        style: {
            color: 'var(--text-color)'
        }
    };

    return (
        <header>
            <div id="logo">
                <Link to="/"><img src="/logo_text.png" alt="FlotteKüche" /></Link>
            </div>
            {showSearch && setSearchInput === undefined && <Autocomplete
                size="small"
                className='search-bar'
                options={results}
                getOptionLabel={(option) =>
                    typeof option === 'string' ? option : option.title
                }
                onInputChange={(_e, val) => {
                    setResults([])
                    setSearch(val)
                    setLoading(val.length > 0)
                }}
                renderOption={(props, option) => {
                    return (
                        <Link  {...props} className='search-result' to={`/recipe/${option.id_}`}>{option.title}</Link>
                    );
                }}
                loading={loading}
                noOptionsText="Keine passenden Rezepte gefunden."
                popupIcon={null}
                slotProps={{ paper: { className: 'search-paper' } }}
                renderInput={(params) => <TextField {...params} placeholder="Rezepte suchen" slotProps={{
                    ...params.slotProps,
                    input: {
                        ...params.slotProps.input,
                        ...inputProps,
                        startAdornment: (<InputAdornment position="start" sx={{ color: 'var(--text-color)' }}> <SearchIcon />
                        </InputAdornment>)
                    }
                }} sx={{
                    '& .MuiOutlinedInput-root': {
                        '& fieldset': {
                            borderColor: 'var(--input-border)',
                        },
                        '&:hover fieldset': {
                            borderColor: 'var(--input-border)',
                        },
                        '&.Mui-focused fieldset': {
                            borderColor: 'var(--primary-color)',
                        },
                        backgroundColor: 'var(--input-bg)',
                    },
                }} />} />
            }
            {showSearch && setSearchInput !== undefined && <TextField
                size="small"
                className='search-bar'
                value={searchInput}
                placeholder="Rezepte suchen"
                slotProps={{
                    input: {
                        ...inputProps,
                        startAdornment: (<InputAdornment position="start" sx={{ color: 'var(--text-color)' }}> <SearchIcon />
                        </InputAdornment>)
                    }
                }}
                sx={{
                    '& .MuiOutlinedInput-root': {
                        '& fieldset': {
                            borderColor: 'var(--input-border)',
                        },
                        '&:hover fieldset': {
                            borderColor: 'var(--input-border)',
                        },
                        '&.Mui-focused fieldset': {
                            borderColor: 'var(--primary-color)',
                        },
                        backgroundColor: 'var(--input-bg)',
                    },
                }}
                onChange={(e) => {
                    setSearchInput(e.target.value)
                }} />}
            <div className="header-buttons">
                <button onClick={toggleThemeMode} className="theme-toggle" aria-label={mode === 'dark' ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}>
                    {mode !== 'dark' ? <DarkModeIcon /> : <LightModeIcon />}
                </button>
                {gateUnlocked && !loggedIn && <Link id="login" to="/login"><button>Anmelden</button></Link>}
                {gateUnlocked && loggedIn && <Link id="create-recipe" to="/create"><button>Neues Rezept</button></Link>}
            </div>
        </header>
    );
}

export default Header;

import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
import { Stack } from '@mui/material';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import React, { useContext, useEffect, useState } from 'react';
import { ThreeDots } from 'react-loader-spinner';
import ImageCarousel from './ImageCarousel.jsx';
import { Link, useParams } from 'react-router-dom';
import { API_BASE, gateFetch, gateImageUrl } from './Config';
import Footer from './Footer.jsx';
import Header from './Header.jsx';
import './Recipe.css';
import { AuthContext, InitialDataContext } from './contexts.js';
import { getYeastConversion } from './yeastConversion.js';
import { unitLabels } from './recipeDisplayLabels.js';

// Constants
const ROUNDING_DECIMAL_PLACES = 2;
const WARNING_MESSAGES = {
    INVALID_NUMBER: 'Bitte gib eine gültige Zahl ein.',
    AMOUNT_TOO_SMALL: 'Die Menge muss größer als 0 sein.',
    PORTIONS_TOO_SMALL: 'Die Portionsanzahl muss größer als 0 sein.'
};

function Recipe({ recipe }) {
    if (recipe === null || recipe.id_ === undefined) {
        return null;
    }

    return <RecipeContent key={recipe.id_} recipe={recipe} />;
}

function RecipeContent({ recipe }) {
    const { token, user, isAdmin } = useContext(AuthContext);

    const [wishedPortions, setWishedPortions] = useState(recipe.portions);
    const galleryImages = recipe.cover_image === null
        ? recipe.gallery_images
        : [recipe.cover_image, ...recipe.gallery_images];
    const [ingredients] = useState(() => {
        const groups = {};
        (recipe.ingredients || []).forEach((ingredient, index) => {
            const group = ingredient.group || '';
            if (!groups[group]) {
                groups[group] = [];
            }
            groups[group].push({
                ...ingredient,
                id: `${group}-${index}`
            });
        });

        return Object.entries(groups).map(([groupName, groupIngredients]) => ({
            group: groupName,
            ingredients: groupIngredients
        }));
    });
    const [customAmounts, setCustomAmounts] = useState({});
    const [editingIngredient, setEditingIngredient] = useState(null);
    const [editingPortions, setEditingPortions] = useState(false);
    const [warnings, setWarnings] = useState({});

    const calculateAmount = (ingredient, portions) => {
        const baseAmount = ingredient.amount;
        const ratio = portions / recipe.portions;
        return Math.round(baseAmount * ratio * Math.pow(10, ROUNDING_DECIMAL_PLACES)) / Math.pow(10, ROUNDING_DECIMAL_PLACES);
    };

    const roundToDecimals = (value) => {
        return Math.round(value * Math.pow(10, ROUNDING_DECIMAL_PLACES)) / Math.pow(10, ROUNDING_DECIMAL_PLACES);
    };

    const handleIngredientAmountChange = (ingredientId, inputValue) => {
        const ingredient = findIngredientById(ingredientId);
        if (!ingredient) return;

        setCustomAmounts(prev => ({
            ...prev,
            [ingredientId]: inputValue
        }));
    };

    const clearWarning = (key) => {
        setWarnings(prev => {
            const newWarnings = { ...prev };
            delete newWarnings[key];
            return newWarnings;
        });
    };

    const setWarning = (key, message) => {
        setWarnings(prev => ({
            ...prev,
            [key]: message
        }));
    };

    const validateAndApplyIngredientChange = (ingredientId) => {
        const ingredient = findIngredientById(ingredientId);
        if (!ingredient) return;

        const inputValue = String(customAmounts[ingredientId] || '');
        clearWarning(ingredientId);

        // Handle empty or partial decimal input
        if (inputValue === '' || inputValue === '.' || inputValue.endsWith('.') || inputValue === '0.') {
            return;
        }

        const newAmount = parseFloat(inputValue);
        if (isNaN(newAmount)) {
            setWarning(ingredientId, WARNING_MESSAGES.INVALID_NUMBER);
            return;
        }

        if (newAmount <= 0) {
            setWarning(ingredientId, WARNING_MESSAGES.AMOUNT_TOO_SMALL);
            return;
        }

        // Valid input - apply changes
        const newPortions = (newAmount / ingredient.amount) * recipe.portions;
        setWishedPortions(newPortions);

        // Update custom amounts for other ingredients
        const newCustomAmounts = {};
        ingredients.forEach(group => {
            group.ingredients.forEach(ing => {
                if (ing.id !== ingredientId) {
                    newCustomAmounts[ing.id] = calculateAmount(ing, newPortions);
                }
            });
        });
        setCustomAmounts(newCustomAmounts);
    };

    const findIngredientById = (ingredientId) => {
        for (const group of ingredients) {
            for (const ingredient of group.ingredients) {
                if (ingredient.id === ingredientId) {
                    return ingredient;
                }
            }
        }
        return null;
    };

    const getDisplayAmount = (ingredient) => {
        // If there are any warnings, show 0 for all ingredients
        if (Object.keys(warnings).length > 0) {
            return 0;
        }

        if (customAmounts[ingredient.id] !== undefined) {
            return customAmounts[ingredient.id];
        }
        return calculateAmount(ingredient, wishedPortions);
    };

    const getDisplayAmountForInput = (ingredient) => {
        if (customAmounts[ingredient.id] !== undefined) {
            return customAmounts[ingredient.id];
        }
        return calculateAmount(ingredient, wishedPortions);
    };

    const getDisplayPortionsForInput = () => {
        if (wishedPortions === '') return "";
        return wishedPortions;
    };

    const getDisplayPortions = () => {
        // If there are any warnings, show 0 for portions
        if (Object.keys(warnings).length > 0) {
            return 0;
        }

        if (wishedPortions <= 0) return 0;
        return roundToDecimals(wishedPortions);
    };

    const handlePortionsChange = (inputValue) => {
        setWishedPortions(inputValue);
    };

    const validateAndApplyPortionsChange = () => {
        const inputValue = String(wishedPortions);
        clearWarning('portions');

        // Handle empty or partial decimal input
        if (inputValue === '' || inputValue === '.' || inputValue.endsWith('.') || inputValue === '0.') {
            return;
        }

        const newPortions = parseFloat(inputValue);
        if (isNaN(newPortions)) {
            setWarning('portions', WARNING_MESSAGES.INVALID_NUMBER);
            return;
        }

        if (newPortions <= 0) {
            setWarning('portions', WARNING_MESSAGES.PORTIONS_TOO_SMALL);
            return;
        }

        // Valid input - apply changes
        setWishedPortions(newPortions);
        setCustomAmounts({}); // Reset custom amounts when portions change
    };

    const renderIngredientInput = (ingredient) => {
        const yeastConversion = getYeastConversion(ingredient, getDisplayAmount(ingredient));
        return (
            <div className="ingredient-row">
                <div className="ingredient-amount-and-name">
                    <div className="ingredient-amount">
                        {editingIngredient === ingredient.id ? (
                            <input
                                type="number"
                                step="any"
                                inputMode="decimal"
                                // iOS Safari ignores autocomplete="off"; a "search" name keeps it from offering passwords
                                name="ingredient-amount-search"
                                autoComplete="off"
                                data-1p-ignore
                                data-lpignore="true"
                                value={getDisplayAmountForInput(ingredient)}
                                onChange={(e) => handleIngredientAmountChange(ingredient.id, e.target.value)}
                                onBlur={() => {
                                    validateAndApplyIngredientChange(ingredient.id);
                                    setEditingIngredient(null);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        validateAndApplyIngredientChange(ingredient.id);
                                        setEditingIngredient(null);
                                    }
                                }}
                                autoFocus
                                aria-label={"Menge für " + ingredient.name}
                                className="amount-input"
                            />
                        ) : (
                            <span
                                className="clickable-amount"
                                onClick={() => setEditingIngredient(ingredient.id)}
                            >
                                {getDisplayAmount(ingredient)} {unitLabels[ingredient.unit] ?? ingredient.unit}
                            </span>
                        )}
                    </div>
                    <div className="ingredient-name-container">
                        <span className="ingredient-name">{ingredient.name}</span>
                        {yeastConversion && (
                            <span className="yeast-conversion" title={yeastConversion.title}>
                                {yeastConversion.text}
                            </span>
                        )}
                    </div>
                </div>
                {warnings[ingredient.id] && (
                    <div className="warning-message">
                        {warnings[ingredient.id]}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div>
            <div className='recipeHero'>
                <div className="recipeHeroMedia">
                    {galleryImages.length > 0 ? (
                        <ImageCarousel>
                            {galleryImages.map((image, index) =>
                                <img key={index} className="carousel-image" src={gateImageUrl(API_BASE + "image/" + image)} alt={recipe.title} />
                            )}
                        </ImageCarousel>
                    ) : (
                        <div className="recipeHeroPlaceholder">Kein Bild vorhanden</div>
                    )}
                </div>
                <div className="recipeHeroInfo">
                    <div className="recipeHeroTopline">
                        <span className="recipeHeroEyebrow">
                            {recipe.creator_name ? `Rezept von ${recipe.creator_name}` : 'Rezept'}
                        </span>
                        {
                            (isAdmin || parseInt(user) === recipe.creator_id) &&
                            <Stack className="recipeHeroActions" direction="row" alignItems="center" gap={1}>
                                <IconButton component={Link} to={"/edit/" + recipe.id_} aria-label="Rezept bearbeiten">
                                    <EditIcon />
                                </IconButton>
                                <DeleteAlertDialog recipe_id={recipe.id_} token={token} />
                            </Stack>
                        }
                    </div>
                    <h2>{recipe.title}</h2>
                    <div className="recipeHeroMeta">
                        <span className="recipeMetaTime">
                            <TimerOutlinedIcon sx={{ fontSize: 14 }} />
                            {recipe.cooking_time} min
                        </span>
                        {recipe.categories.map((category, index) => (
                            <span key={index} className="recipeMetaCategory">{category}</span>
                        ))}
                    </div>
                    {recipe.description && <p className='recipeDescription'>{recipe.description}</p>}
                </div>
            </div>
            <div className="recipeBody">
            <div className='card'>
                <h2>Zutaten</h2>
                <div className="ingredients-list">
                    <div className="portions-row">
                        <div className="portions-amount-and-label">
                            <div className="portions-amount">
                                {editingPortions ? (
                                    <input
                                        type="number"
                                        step="any"
                                        inputMode="decimal"
                                        // iOS Safari ignores autocomplete="off"; a "search" name keeps it from offering passwords
                                        name="portions-search"
                                        autoComplete="off"
                                        data-1p-ignore
                                        data-lpignore="true"
                                        value={getDisplayPortionsForInput()}
                                        onChange={e => handlePortionsChange(e.target.value)}
                                        onBlur={() => {
                                            validateAndApplyPortionsChange();
                                            setEditingPortions(false);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                validateAndApplyPortionsChange();
                                                setEditingPortions(false);
                                            }
                                        }}
                                        autoFocus
                                        aria-label="Portionsanzahl"
                                        className="portions-input"
                                    />
                                ) : (
                                    <span
                                        className="clickable-portions"
                                        onClick={() => setEditingPortions(true)}
                                    >
                                        {getDisplayPortions()}
                                    </span>
                                )}
                            </div>
                            <div className="portions-label-container">
                                <span className="portions-label">Portionen</span>
                            </div>
                        </div>

                        {warnings['portions'] && (
                            <div className="warning-message">
                                {warnings['portions']}
                            </div>
                        )}
                    </div>
                    {
                        ingredients.map((ingredientGroup, groupIndex) => (
                            <div key={groupIndex}>
                                {ingredients.length > 1 &&
                                    <div>
                                        <h3>{ingredientGroup.group || 'Zutaten'}</h3>
                                        {ingredientGroup.ingredients.map((ingredient, ingredientIndex) => (
                                            <div key={ingredientIndex} className="ingredient-item">
                                                {renderIngredientInput(ingredient)}
                                            </div>
                                        ))}
                                    </div>
                                }
                                {ingredients.length === 1 &&
                                    <div >

                                        {ingredientGroup.ingredients.map((ingredient, ingredientIndex) => (
                                            <div key={ingredientIndex} className="ingredient-item">
                                                {renderIngredientInput(ingredient)}
                                            </div>
                                        ))}
                                    </div>
                                }

                            </div>
                        ))}
                </div>


            </div>
            <div className='recipeSteps'>
                <h2 className="recipeSectionTitle">Zubereitung</h2>
                {recipe.steps.sort(function (a, b) {
                    if (a.order_id < b.order_id) return -1
                    if (a.order_id > b.order_id) return 1
                    return 0
                }).map((step, index) => (
                    <div key={index} className="recipeStep">
                        <div className="stepCounter">
                            <div className="stepCounterTopLine"></div>
                            <div className="stepCounterCircle">{index + 1}</div>
                            <div className="stepCounterBottomLine"></div>
                        </div>
                        <div className='imageCard recipeStepContent'>
                            {step.images.length > 0 && <ImageCarousel className="recipeStepCarousel">
                                {step.images.map((image, imgIndex) => (
                                    <img key={imgIndex} className="carousel-image" src={gateImageUrl(API_BASE + "image/" + image)} alt={"Schritt " + (index + 1) + ", Bild " + (imgIndex + 1)} />
                                ))}
                            </ImageCarousel>}
                            <span className="instructionText">{step.step}</span>
                        </div>
                    </div>
                ))}
            </div>
            </div>
        </div >
    );
}

function DeleteAlertDialog({ recipe_id, token }) {
    const [open, setOpen] = React.useState(false);

    const handleClickOpen = () => {
        setOpen(true);
    };

    const handleClose = () => {
        setOpen(false);
    };

    const handleDeleteTrue = async () => {
        const response = await gateFetch(API_BASE + 'recipe/' + recipe_id, {
            method: 'DELETE',
            headers: {
                "Authorization": "Bearer " + token,
            }
        })
        handleClose()
        if (response.ok) {
            window.location.href = '/';
        }
    }

    return (
        <React.Fragment>
            <IconButton onClick={handleClickOpen} aria-label="Rezept löschen" color="error">
                <DeleteIcon />
            </IconButton>
            <Dialog
                open={open}
                onClose={handleClose}
                aria-labelledby="alert-dialog-title"
                aria-describedby="alert-dialog-description"
            >
                <DialogTitle id="alert-dialog-title" style={{ color: 'var(--text-color)' }}>
                    {"Möchtest du dieses Rezept wirklich löschen?"}
                </DialogTitle>
                <DialogActions>
                    <button onClick={handleDeleteTrue} className="deleteButton">Löschen</button>
                    <button onClick={handleClose} autoFocus>
                        Abbrechen
                    </button>
                </DialogActions>
            </Dialog >
        </React.Fragment >
    );
}


function RecipePage() {
    const { recipeId } = useParams();
    const initialData = useContext(InitialDataContext);
    const [recipe, setRecipe] = useState(() => (
        String(initialData.recipe?.id_) === recipeId ? initialData.recipe : null
    ));

    useEffect(() => {
        if (recipe !== null && String(recipe.id_) === recipeId) {
            return;
        }
        gateFetch(API_BASE + 'recipe/specific/' + recipeId)
            .then((response) => {
                if (!response.ok) {
                    throw new Error('Network response was not ok');
                }
                return response.json()
            })
            .then((data) => {
                setRecipe(data)
                document.title = "FlotteKüche - " + data.title + " Rezept";
            })
            .catch((err) => {
                console.log(err.message)
                window.location.href = '/';
            });
    }, [recipeId, recipe]);

    return (
        <div className="recipePage main arcane">
            <Header />
            <div className='content'>
                <Recipe recipe={recipe} />
            </div>
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
            }}>
                <ThreeDots
                    visible={recipe === null}
                    height="80"
                    width="80"
                    color="var(--dark-green)"
                    radius="9"
                    ariaLabel="Rezept wird geladen"
                    wrapperStyle={{}}
                    wrapperClass=""
                />
            </div>
            <Footer />
        </div>
    );
}

export default RecipePage;

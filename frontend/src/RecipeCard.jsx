import RamenDiningOutlinedIcon from '@mui/icons-material/RamenDiningOutlined';
import React from 'react';
import { API_BASE, gateImageUrl } from './Config';
import './RecipeCard.css';
import { Stack } from '@mui/material';
import AccessTimeIcon from '@mui/icons-material/AccessTime';

function RecipeCard({ recipe }) {
    return (
        <div className="recipe-card">
            <div className="image-container">
                {recipe.cover_image !== null ? (
                    <img src={gateImageUrl(API_BASE + "image/" + recipe.cover_image)} alt={recipe.title} />
                ) : (
                    <div className="missingImage">
                        <RamenDiningOutlinedIcon />
                        <span className="missingImage-label">Kein Foto</span>
                    </div>
                )}
                {recipe.cooking_time !== null && (
                    <div className="cooking-time-box">
                        <Stack direction="row" spacing={1} alignItems="center">
                            <AccessTimeIcon fontSize="small" />
                            <p>{recipe.cooking_time} min</p>
                        </Stack>
                    </div>
                )}
            </div>

            <div className="recipe-card-body">
                <h3>{recipe.title}</h3>
                <span className="creator">{recipe.creator ? <>von {recipe.creator}</> : "Ein unbekannter Koch"}</span>
                <p className="rating">{recipe.rating}</p>
                <div className="recipe-card-tags">
                    {recipe.categories.map((label, index) => (
                        <span key={index} className="label">{label}</span>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default RecipeCard;

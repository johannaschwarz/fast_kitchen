-- Fast Kitchen schema for SQLite. Applied at startup; every statement must be
-- safe to run again on an existing database.
-- Same tables, columns and cascades as the former MariaDB database. Timestamps
-- are UTC text ('YYYY-MM-DD HH:MM:SS'), booleans 0/1.

CREATE TABLE IF NOT EXISTS Users (
    UserID INTEGER PRIMARY KEY AUTOINCREMENT,
    Username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    Password TEXT NOT NULL,
    IsAdmin INTEGER NOT NULL,
    Disabled INTEGER
);

CREATE TABLE IF NOT EXISTS Recipes (
    RecipeID INTEGER PRIMARY KEY AUTOINCREMENT,
    Title TEXT NOT NULL,
    Description TEXT,
    CookingTime INTEGER,
    CoverImage INTEGER REFERENCES Images (ImageID) ON DELETE SET NULL,
    Portions REAL,
    UserID INTEGER REFERENCES Users (UserID) ON DELETE SET NULL,
    Clicks INTEGER NOT NULL DEFAULT 0,
    CreationTimeStamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS Recipes_CoverImage ON Recipes (CoverImage);
CREATE INDEX IF NOT EXISTS Recipes_UserID ON Recipes (UserID);

CREATE TABLE IF NOT EXISTS RecipeSteps (
    StepID INTEGER PRIMARY KEY AUTOINCREMENT,
    RecipeID INTEGER NOT NULL REFERENCES Recipes (RecipeID) ON DELETE CASCADE ON UPDATE CASCADE,
    OrderID INTEGER NOT NULL,
    Step TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS RecipeSteps_RecipeID ON RecipeSteps (RecipeID);

CREATE TABLE IF NOT EXISTS Images (
    ImageID INTEGER PRIMARY KEY AUTOINCREMENT,
    RecipeID INTEGER REFERENCES Recipes (RecipeID) ON DELETE CASCADE,
    StepID INTEGER REFERENCES RecipeSteps (StepID) ON DELETE SET NULL ON UPDATE CASCADE,
    Image BLOB NOT NULL,
    TimeStamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS Images_RecipeID ON Images (RecipeID);
CREATE INDEX IF NOT EXISTS Images_StepID ON Images (StepID);

CREATE TABLE IF NOT EXISTS Categories (
    RecipeID INTEGER NOT NULL REFERENCES Recipes (RecipeID) ON DELETE CASCADE,
    Category TEXT NOT NULL,
    PRIMARY KEY (RecipeID, Category)
);
CREATE INDEX IF NOT EXISTS Categories_Category ON Categories (Category);

CREATE TABLE IF NOT EXISTS Ingredients (
    IngredientID INTEGER PRIMARY KEY AUTOINCREMENT,
    RecipeID INTEGER NOT NULL REFERENCES Recipes (RecipeID) ON DELETE CASCADE,
    Ingredient TEXT NOT NULL,
    Unit TEXT,
    Amount REAL,
    IngredientGroup TEXT
);
CREATE INDEX IF NOT EXISTS Ingredients_RecipeID ON Ingredients (RecipeID);

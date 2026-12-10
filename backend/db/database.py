import asyncio
import os
import sqlite3
import unicodedata
from abc import ABC, abstractmethod
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

from exceptions import NotFoundException
from models.recipe import (
    CategoryEnum,
    Ingredient,
    Recipe,
    RecipeBase,
    RecipeListing,
    RecipePreview,
    RecipeStep,
    UnitEnum,
)
from models.user import UserInDB
from pydantic import ValidationError
from utils import run_background_task


class SortByEnum(StrEnum):
    """Enum for sorting options."""

    CLICKS = "Clicks"
    TITLE = "Title"
    ID = "RecipeID"
    COOKING_TIME = "CookingTime"


class SortOrderEnum(StrEnum):
    """Enum for sorting options."""

    ASC = "ASC"
    DESC = "DESC"


class Database(ABC):
    """The recipe database."""

    @abstractmethod
    async def create_recipe(self, recipe: RecipeBase, user: UserInDB):
        """
        Create a new recipe in the database.

        Returns:
            The ID of the new recipe.
        """

    @abstractmethod
    async def get_recipe_preview(self, recipe_id: int) -> RecipePreview:
        """
        Get the title and description of a recipe, without counting a view.

        Raises:
            NotFoundException if the recipe could not be found.
        """

    @abstractmethod
    async def get_recipe(self, recipe_id: int) -> Recipe:
        """
        Get a recipe from the database.

        Raises:
            NotFoundException if the recipe could not be found.
            ValidationError if the object could not be validated.

        Returns:
            The recipe object.
        """

    @abstractmethod
    async def get_all_recipes(
        self,
        limit: int | None = None,
        page: int | None = None,
        search_string: str | None = None,
        filter_categories: list[CategoryEnum] | None = None,
        sort_by: SortByEnum = SortByEnum.CLICKS,
        sort_order: SortOrderEnum = SortOrderEnum.DESC,
    ) -> list[RecipeListing]:
        """
        Get all recipes that respect the given filters from the database.

        Returns:
            A list of recipes.
        """

    @abstractmethod
    async def update_recipe(self, recipe: Recipe):
        """
        Update a recipe in the database.

        Returns:
            True if the recipe was updated, False otherwise.
        """

    @abstractmethod
    async def delete_recipe(self, recipe_id: int):
        """
        Delete a recipe from the database.

        Returns:
            True if the recipe was deleted, False otherwise.
        """

    @abstractmethod
    async def is_authorized(self, user_id: int, recipe_id: int) -> bool:
        """Check if the user is authorized to access the recipe."""

    @abstractmethod
    async def create_image(self, image: bytes) -> int:
        """
        Create a new image in the database.

        Returns:
            The ID of the new image.
        """

    @abstractmethod
    async def get_image(self, image_id: int) -> bytes:
        """
        Get an image from the database.

        Raises:
            NotFoundException if the image could not be found.
            ValidationError if the image could not be validated.

        Returns:
            The image object.
        """

    @abstractmethod
    async def delete_image(self, image_id: int):
        """
        Delete an image from the database.

        Raises:
            NotFoundException if the image could not be found.
        """

    @abstractmethod
    async def get_images_by_recipe(self, recipe_id: int) -> list[int]:
        """
        Get the IDs of all images (cover, gallery and step images) of a recipe.

        Returns:
            A list of image IDs.
        """

    @abstractmethod
    async def get_categories(self) -> list[CategoryEnum]:
        """
        Get all categories from the database.

        Returns:
            A list of categories.
        """

    @abstractmethod
    async def get_user_by_username(self, username: str) -> UserInDB:
        """
        Get a user from the database using the username.

        Raises:
            NotFoundException if the user could not be found.

        Returns:
            The user object.
        """

    @abstractmethod
    async def get_user_by_id(self, user_id: int | None) -> UserInDB | None:
        """
        Get a user from the database using the user ID.

        Raises:
            NotFoundException if the user could not be found.

        Returns:
            The user object.
        """

    @abstractmethod
    async def create_user(
        self, username: str, password: str, is_admin: bool
    ) -> UserInDB | None:
        """
        Create a new user in the database.

        Returns:
            The user object.
        """


SCHEMA = (Path(__file__).parent / "schema.sql").read_text(encoding="utf-8")


def fold(value: str | None) -> str | None:
    """Lower-case and drop accents, so "Müsli" matches "musli" as it did in MariaDB."""
    if value is None:
        return None
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def _compare_folded(left: str, right: str) -> int:
    left_key, right_key = fold(left), fold(right)
    return (left_key > right_key) - (left_key < right_key)


@dataclass
class _Result:
    rows: list[tuple]
    lastrowid: int | None
    rowcount: int


class SQLiteDatabase(Database):
    """The recipe database in a local SQLite file.

    One connection on one thread: statements run one at a time off the event
    loop, so concurrent requests need no locking of their own.
    """

    PATH = os.getenv("DATABASE_PATH", "assets/fastkitchen.sqlite3")

    def __init__(self, path: str):
        self._path = path
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="sqlite")
        self._conn: sqlite3.Connection | None = None

    @staticmethod
    async def create(path: str | None = None) -> "SQLiteDatabase":
        database = SQLiteDatabase(path or SQLiteDatabase.PATH)
        await database._call(database._open)
        return database

    def _open(self) -> None:
        # isolation_level=None: autocommit, like the former MySQL pool.
        conn = sqlite3.connect(self._path, isolation_level=None)
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 5000")
        conn.create_function("fold", 1, fold, deterministic=True)
        conn.create_collation("fold", _compare_folded)
        conn.executescript(SCHEMA)
        self._conn = conn

    async def _call(self, function, *args):
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(self._executor, function, *args)

    def _execute_sync(self, sql: str, values: tuple) -> _Result:
        cursor = self._conn.execute(sql, values)
        try:
            return _Result(cursor.fetchall(), cursor.lastrowid, cursor.rowcount)
        finally:
            cursor.close()

    async def _execute(self, sql: str, values: tuple = ()) -> _Result:
        return await self._call(self._execute_sync, sql, tuple(values))

    async def _run_query(self, query: str, values: tuple = ()) -> list[tuple]:
        return (await self._execute(query, values)).rows

    async def create_recipe(self, recipe: RecipeBase, user: UserInDB) -> int:
        """
        Create a new recipe in the database.

        Returns:
            The ID of the new recipe.
        """
        result = await self._execute(
            "INSERT INTO Recipes (Title, Description, CookingTime, CoverImage, Portions, UserID) VALUES (?, ?, ?, ?, ?, ?)",
            (
                recipe.title,
                recipe.description,
                recipe.cooking_time,
                recipe.cover_image
                if recipe.cover_image and recipe.cover_image > 0
                else None,
                recipe.portions,
                user.id_,
            ),
        )
        id_ = result.lastrowid

        for category in recipe.categories:
            await self.create_category(category, id_)
        for ingredient in recipe.ingredients:
            await self._create_ingredient(ingredient, id_)
        for step in recipe.steps:
            await self._create_recipe_step(step, id_)
        for image_id in recipe.gallery_images or []:
            await self._add_recipe_to_image(id_, image_id)

        return id_

    async def get_recipe_preview(self, recipe_id: int) -> RecipePreview:
        """
        Get the title and description of a recipe, without counting a view.

        Raises:
            NotFoundException: if the recipe could not be found.
        """
        rows = await self._run_query(
            "SELECT Title, Description FROM Recipes WHERE RecipeID = ?",
            (recipe_id,),
        )
        if not rows:
            raise NotFoundException(
                f"Recipe with id {recipe_id} not found in database."
            )
        title, description = rows[0]
        return RecipePreview(title=title, description=description)

    async def get_recipe(self, recipe_id: int) -> Recipe:
        """
        Get a recipe from the database.

        Raises:
            NotFoundException: if the recipe could not be found.
            ValidationError: if the object could not be validated.

        Returns:
            The recipe object.
        """
        run_background_task(self._increase_clicks_for_recipe(recipe_id))

        recipe, categories, ingredients, images, steps = await asyncio.gather(
            self._run_query(
                "SELECT r.RecipeID, r.Title, r.Description, r.CookingTime, r.CoverImage, r.Portions, u.Username, u.UserID, r.Clicks FROM Recipes r, Users u WHERE r.RecipeID = ? AND r.UserID = u.UserID",
                (recipe_id,),
            ),
            self.get_categories_by_recipe(recipe_id),
            self._get_ingredients_by_recipe(recipe_id),
            self._get_gallery_images_by_recipe(recipe_id),
            self._get_recipe_steps_by_recipe(recipe_id),
        )

        if not recipe:
            raise NotFoundException(
                f"Recipe with id {recipe_id} not found in database."
            )

        (
            id_,
            title,
            description,
            cooking_time,
            cover_image,
            portions,
            user_name,
            user_id,
            clicks,
        ) = recipe[0]

        return Recipe(
            id_=id_,
            title=title,
            creator_name=user_name,
            creator_id=user_id,
            description=description,
            ingredients=ingredients,
            portions=portions,
            cooking_time=cooking_time,
            steps=steps,
            categories=categories,
            cover_image=cover_image,
            gallery_images=images,
            clicks=clicks,
        )

    async def _increase_clicks_for_recipe(self, recipe_id: int):
        """
        Increase the number of clicks for a recipe in the database.
        """
        await self._run_query(
            "UPDATE Recipes SET Clicks = Clicks + 1 WHERE RecipeID = ?", (recipe_id,)
        )

    async def get_all_recipes(
        self,
        limit: int | None = None,
        page: int | None = None,
        search_string: str | None = None,
        filter_categories: list[CategoryEnum] | None = None,
        sort_by: SortByEnum = SortByEnum.CLICKS,
        sort_order: SortOrderEnum = SortOrderEnum.DESC,
    ) -> list[RecipeListing]:
        """
        Get all recipes from the database.

        Returns:
            A list of recipes.
        """
        if not search_string:
            search_string = ""
        # Both are enum values, never user text.
        order_by = f"{SortByEnum(sort_by)}"
        if order_by == SortByEnum.TITLE:
            order_by += " COLLATE fold"
        order_by += f" {SortOrderEnum(sort_order)}"

        if limit:
            limitation_query = " LIMIT ?"
            limit_parameters = (limit,)
            if page:
                limitation_query += " OFFSET ?"
                limit_parameters = (limit, (page - 1) * limit)
        else:
            limitation_query = ""
            limit_parameters = tuple()

        matches = "(fold(r.Title) LIKE '%' || fold(?) || '%' OR fold(r.Description) LIKE '%' || fold(?) || '%')"
        if filter_categories:
            result = await self._run_query(
                f"SELECT DISTINCT r.RecipeID, r.Title, r.Description, r.CoverImage, r.UserID, r.Clicks, r.CookingTime FROM Recipes r, Categories c WHERE {matches} AND c.RecipeID = r.RecipeID AND c.Category IN ({', '.join(['?'] * len(filter_categories))}) GROUP BY r.RecipeID HAVING COUNT(c.Category) = ? ORDER BY {order_by}{limitation_query}",
                (
                    search_string,
                    search_string,
                    *filter_categories,
                    len(filter_categories),
                )
                + limit_parameters,
            )
        else:
            result = await self._run_query(
                f"SELECT r.RecipeID, r.Title, r.Description, r.CoverImage, r.UserID, r.Clicks, r.CookingTime FROM Recipes r WHERE {matches} ORDER BY {order_by}{limitation_query}",
                (search_string, search_string) + limit_parameters,
            )
        recipes = []
        recipe_categories, creators = await asyncio.gather(
            asyncio.gather(*(self.get_categories_by_recipe(r[0]) for r in result)),
            asyncio.gather(*(self.get_user_by_id(r[4]) for r in result)),
        )
        for (
            (
                id_,
                title,
                description,
                image,
                user_id,
                clicks,
                cooking_time,
            ),
            categories,
            creator,
        ) in zip(result, recipe_categories, creators):
            try:
                recipes.append(
                    RecipeListing(
                        id_=id_,
                        title=title if title else "",
                        description=description if description else "",
                        cover_image=image,
                        categories=categories,
                        creator=(creator.username if user_id else None),
                        clicks=clicks,
                        cooking_time=cooking_time,
                    )
                )
            except ValidationError:
                print(f"Recipe with id {id_} could not be validated.")
                continue

        return recipes

    async def get_recipes_by_category(self, category: CategoryEnum) -> list[int]:
        """
        Get all recipes by category from the database.

        Returns:
            A list of recipe IDs.
        """
        result = await self._run_query(
            "SELECT RecipeID FROM Categories WHERE Category = ?", (category,)
        )
        return [recipe_id for (recipe_id,) in result]

    async def update_recipe(self, recipe: Recipe):
        """
        Update a recipe in the database.

        Raises:
            UpdateFailedException: if the recipe could not be updated.
        """
        await self._execute(
            "UPDATE Recipes SET Title = ?, Description = ?, CookingTime = ?, CoverImage = ?, Portions = ? WHERE RecipeID = ?",
            (
                recipe.title,
                recipe.description,
                recipe.cooking_time,
                recipe.cover_image
                if recipe.cover_image and recipe.cover_image > 0
                else None,
                recipe.portions,
                recipe.id_,
            ),
        )

        await self._update_categories_by_recipe(recipe)
        await self._update_ingredients_by_recipe(recipe)
        await self._update_images_by_recipe(recipe)
        await self._update_recipe_steps_by_recipe(recipe)

    async def delete_recipe(self, recipe_id: int) -> bool:
        """
        Delete a recipe from the database.

        Returns:
            True if the recipe was deleted, False otherwise.
        """
        result = await self._execute(
            "DELETE FROM Recipes WHERE RecipeID = ?", (recipe_id,)
        )
        if result.rowcount == 0:
            raise NotFoundException(
                f"Recipe with id {recipe_id} not found in database."
            )

    async def is_authorized(self, user_id: int, recipe_id: int) -> bool:
        """Check if the user is authorized to access the recipe."""
        rows = await self._run_query(
            "SELECT IsAdmin, Disabled FROM Users WHERE UserID = ?", (user_id,)
        )
        is_admin, disabled = rows[0]
        if disabled:
            return False
        if is_admin:
            return True
        rows = await self._run_query(
            "SELECT UserID FROM Recipes WHERE RecipeID = ?", (recipe_id,)
        )
        return rows[0][0] == user_id

    async def _create_recipe_step(self, recipe_step: RecipeStep, recipe_id: int):
        """
        Create a new recipe step in the database.

        Returns:
            The ID of the new recipe step.
        """
        result = await self._execute(
            "INSERT INTO RecipeSteps (RecipeID, OrderID, Step) VALUES (?, ?, ?)",
            (recipe_id, recipe_step.order_id, recipe_step.step),
        )
        id_ = result.lastrowid
        if not recipe_step.images:
            return
        for image_id in recipe_step.images:
            await self._add_recipe_step_to_image(id_, image_id)

    async def _get_recipe_steps_by_recipe(self, recipe_id: int) -> list[RecipeStep]:
        """
        Get all recipe steps for a recipe from the database.

        Returns:
            A list of recipe steps.
        """
        result = await self._run_query(
            "SELECT StepID, OrderID, Step FROM RecipeSteps WHERE RecipeID = ? ORDER BY StepID",
            (recipe_id,),
        )
        steps = []
        for step_id, order_id, step in result:
            images = await self._get_images_by_recipe_step(step_id)
            steps.append(RecipeStep(order_id=order_id, step=step, images=images))
        return steps

    async def _update_recipe_steps_by_recipe(self, recipe: Recipe):
        """Update the steps for a recipe in the database."""
        await self._execute(
            "DELETE FROM RecipeSteps WHERE RecipeID = ?", (recipe.id_,)
        )
        for step in recipe.steps:
            await self._create_recipe_step(step, recipe.id_)

    async def create_image(self, image: bytes) -> int:
        """
        Create a new image in the database.

        Returns:
            The ID of the new image.
        """
        result = await self._execute(
            "INSERT INTO Images (Image) VALUES (?)", (sqlite3.Binary(image),)
        )
        return result.lastrowid

    async def get_image(self, image_id: int) -> bytes:
        """
        Get an image from the database.

        Raises:
            NotFoundException: if the image could not be found.

        Returns:
            The image object.
        """
        rows = await self._run_query(
            "SELECT Image FROM Images WHERE ImageID = ?", (image_id,)
        )
        if not rows:
            raise NotFoundException(f"Image with id {image_id} not found in database.")
        return bytes(rows[0][0])

    async def delete_image(self, image_id: int):
        """
        Delete an image from the database.

        Raises:
            NotFoundException: if the image could not be found.
        """
        await self._run_query("DELETE FROM Images WHERE ImageID = ?", (image_id,))

    async def get_images_by_recipe(self, recipe_id: int) -> list[int]:
        """
        Get the IDs of all images (cover, gallery and step images) of a recipe.

        Returns:
            A list of image IDs.
        """
        result = await self._run_query(
            "SELECT ImageID FROM Images WHERE RecipeID = ? ORDER BY ImageID",
            (recipe_id,),
        )
        return [image_id for (image_id,) in result]

    async def _get_gallery_images_by_recipe(self, recipe_id: int) -> list[int]:
        """
        Get all gallery images for a recipe from the database.

        Returns:
            A list of images.
        """
        result = await self._run_query(
            "SELECT i.ImageID FROM Images i, Recipes r WHERE i.RecipeID = ? AND r.RecipeID = i.RecipeID AND i.StepID IS NULL AND i.ImageID != r.CoverImage ORDER BY i.ImageID",
            (recipe_id,),
        )
        return [image_id for (image_id,) in result]

    async def _update_images_by_recipe(self, recipe: Recipe):
        """
        Update the images for a recipe in the database.
        """
        current_images = [
            image_id
            for (image_id,) in await self._run_query(
                "SELECT ImageID FROM Images WHERE RecipeID = ?", (recipe.id_,)
            )
        ]
        recipe_images = set(recipe.gallery_images) | {recipe.cover_image}
        deleted_images = [
            image_id for image_id in current_images if image_id not in recipe_images
        ]
        added_images = [
            image_id for image_id in recipe_images if image_id not in current_images
        ]
        for image_id in deleted_images:
            await self._delete_image(image_id)
        for image_id in added_images:
            await self._add_recipe_to_image(recipe.id_, image_id)

    async def _add_recipe_to_image(self, recipe_id: int, image_id: int):
        """
        Add a recipe to an image in the database.
        """
        await self._execute(
            "UPDATE Images SET RecipeID = ? WHERE ImageID = ?", (recipe_id, image_id)
        )

    async def _add_recipe_step_to_image(self, step_id: int, image_id: int):
        """
        Add a recipe step to an image in the database.
        """
        await self._execute(
            "UPDATE Images SET StepID = ? WHERE ImageID = ?", (step_id, image_id)
        )

    async def _get_images_by_recipe_step(self, step_id: int) -> list[int]:
        """
        Get all images for a recipe step from the database.

        Returns:
            A list of images.
        """
        result = await self._run_query(
            "SELECT ImageID FROM Images WHERE StepID = ? ORDER BY ImageID", (step_id,)
        )
        return [image_id for (image_id,) in result]

    async def _delete_image(self, image_id: int):
        """
        Delete an image from the database.

        Raises:
            NotFoundException: if the image could not be found.
        """
        result = await self._execute(
            "DELETE FROM Images WHERE ImageID = ?", (image_id,)
        )
        if result.rowcount == 0:
            raise NotFoundException(f"Image with id {image_id} not found in database.")

    async def delete_unused_images(self):
        """
        Delete all images that are not used in any recipe.
        """
        await self._execute(
            "DELETE FROM Images WHERE RecipeID IS NULL AND TimeStamp < datetime('now', '-1 day')"
        )

    async def create_category(self, category: CategoryEnum, recipe_id: int):
        """
        Create a new category in the database.
        """
        if category not in CategoryEnum:
            return
        await self._execute(
            "INSERT INTO Categories (RecipeID, Category) VALUES (?, ?)",
            (recipe_id, category),
        )

    async def get_categories_by_recipe(self, recipe_id: int) -> list[CategoryEnum]:
        """
        Get all categories for a recipe from the database.

        Returns:
            A list of categories.
        """
        result = await self._run_query(
            "SELECT Category FROM Categories WHERE RecipeID = ?", (recipe_id,)
        )
        return [category for (category,) in result]

    async def _update_categories_by_recipe(self, recipe: Recipe):
        """
        Update the categories for a recipe in the database.
        """
        await self._execute(
            "DELETE FROM Categories WHERE RecipeID = ?", (recipe.id_,)
        )
        for category in recipe.categories:
            await self.create_category(category, recipe.id_)

    async def delete_category(self, category: str, recipe_id: int):
        """
        Delete a category from the database.
        """
        await self._run_query(
            "DELETE FROM Categories WHERE RecipeID = ? AND Category = ?",
            (recipe_id, category),
        )

    async def get_categories(self) -> list[str]:
        """
        Get all categories from the database.

        Returns:
            A list of categories.
        """
        return [
            category
            for (category,) in await self._run_query(
                "SELECT DISTINCT Category FROM Categories"
            )
        ]

    async def _create_ingredient(self, ingredient: Ingredient, recipe_id: int):
        """
        Create a new ingredient in the database.
        """
        await self._execute(
            "INSERT INTO Ingredients (RecipeID, Ingredient, Unit, Amount, IngredientGroup) VALUES (?, ?, ?, ?, ?)",
            (
                recipe_id,
                ingredient.name,
                str(ingredient.unit),
                ingredient.amount,
                ingredient.group,
            ),
        )

    async def _get_ingredients_by_recipe(self, recipe_id: int) -> list[Ingredient]:
        """
        Get all ingredients for a recipe from the database.

        Returns:
            A list of ingredients.
        """
        result = await self._run_query(
            "SELECT Ingredient, Unit, Amount, IngredientGroup FROM Ingredients WHERE RecipeID = ? ORDER BY IngredientID",
            (recipe_id,),
        )
        return [
            Ingredient(name=ingredient, unit=UnitEnum(unit), amount=amount, group=group)
            for ingredient, unit, amount, group in result
        ]

    async def _update_ingredients_by_recipe(self, recipe: Recipe):
        """
        Update the ingredients for a recipe in the database.
        """
        await self._execute(
            "DELETE FROM Ingredients WHERE RecipeID = ?", (recipe.id_,)
        )
        for ingredient in recipe.ingredients:
            await self._create_ingredient(ingredient, recipe.id_)

    async def get_user_by_username(self, username: str) -> UserInDB:
        """
        Get a user from the database.

        Raises:
            NotFoundException if the user could not be found.

        Returns:
            The user object.
        """
        rows = await self._run_query(
            "SELECT UserID, Username, Password, IsAdmin, Disabled FROM Users WHERE Username = ?",
            (username,),
        )
        if not rows:
            raise NotFoundException(
                f"User with username {username} not found in database."
            )
        user_id, username, password, is_admin, disabled = rows[0]
        return UserInDB(
            username=username,
            disabled=disabled,
            id_=user_id,
            is_admin=is_admin,
            hashed_password=password,
        )

    async def get_user_by_id(self, user_id: int | None) -> UserInDB:
        """
        Get a user from the database using the user ID.

        Raises:
            NotFoundException if the user could not be found.

        Returns:
            The user object.
        """
        if user_id is None:
            return None
        result = await self._run_query(
            "SELECT Username, Password, IsAdmin, Disabled FROM Users WHERE UserID = ?",
            (user_id,),
        )
        if len(result) == 0:
            raise NotFoundException(f"User with id {user_id} not found in database.")
        username, password, is_admin, disabled = result[0]
        return UserInDB(
            username=username,
            disabled=disabled,
            id_=user_id,
            is_admin=is_admin,
            hashed_password=password,
        )

    async def create_user(
        self, username: str, password: str, is_admin: bool
    ) -> UserInDB | None:
        try:
            result = await self._execute(
                "INSERT INTO Users (Username, Password, IsAdmin, Disabled) VALUES (?, ?, ?, 0)",
                (username, password, int(is_admin)),
            )
        except sqlite3.IntegrityError as e:
            raise ValueError("User already exists in database.") from e

        if result.rowcount == 0:
            return None
        return UserInDB(
            username=username,
            disabled=False,
            id_=result.lastrowid,
            is_admin=is_admin,
            hashed_password=password,
        )

    async def close(self):
        if self._conn is not None:
            await self._call(self._conn.close)
            self._conn = None
        self._executor.shutdown(wait=True)

"""Tests for the SQLite database layer. Run from backend/:

    python -m unittest discover tests
"""

import sqlite3
import tempfile
import unittest
from pathlib import Path

from db.database import SortByEnum, SortOrderEnum, SQLiteDatabase
from exceptions import NotFoundException
from models.recipe import CategoryEnum, Ingredient, Recipe, RecipeBase, RecipeStep, UnitEnum


def recipe(title, description="", categories=(), images=(), step_images=()):
    return RecipeBase(
        title=title,
        description=description,
        portions=2,
        cooking_time=30,
        categories=list(categories),
        ingredients=[
            Ingredient(name="Mehl", unit=UnitEnum.G, amount=250.5, group="Teig"),
            Ingredient(name="Salz", unit=UnitEnum.TSP, amount=0.5),
        ],
        steps=[
            RecipeStep(order_id=1, step="Kneten", images=list(step_images) or None),
            RecipeStep(order_id=2, step="Backen"),
        ],
        gallery_images=list(images),
        cover_image=images[0] if images else None,
    )


class SQLiteDatabaseTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / "test.sqlite3"
        self.db = await SQLiteDatabase.create(str(self.path))
        self.user = await self.db.create_user("Niklas", "hash", False)

    async def asyncTearDown(self):
        await self.db.close()
        self.directory.cleanup()

    async def test_users_are_unique_ignoring_case(self):
        self.assertEqual((await self.db.get_user_by_username("Niklas")).id_, self.user.id_)
        with self.assertRaises(ValueError):
            await self.db.create_user("niklas", "other", False)
        with self.assertRaises(NotFoundException):
            await self.db.get_user_by_username("nobody")

    async def test_recipe_round_trip(self):
        cover = await self.db.create_image(b"\x89PNG\x00cover")
        gallery = await self.db.create_image(b"\x00gallery\xff")
        step_image = await self.db.create_image(b"step")
        recipe_id = await self.db.create_recipe(
            recipe("Flammkuchen", "Dünn", [CategoryEnum.VEGETARIAN], [cover, gallery], [step_image]),
            self.user,
        )

        stored = await self.db.get_recipe(recipe_id)
        self.assertEqual(stored.title, "Flammkuchen")
        self.assertEqual(stored.creator_name, "Niklas")
        self.assertEqual(stored.categories, [CategoryEnum.VEGETARIAN])
        self.assertEqual([i.amount for i in stored.ingredients], [250.5, 0.5])
        self.assertEqual([s.step for s in stored.steps], ["Kneten", "Backen"])
        self.assertEqual(stored.steps[0].images, [step_image])
        self.assertEqual(stored.cover_image, cover)
        self.assertEqual(stored.gallery_images, [gallery])
        self.assertEqual(await self.db.get_image(gallery), b"\x00gallery\xff")
        self.assertEqual((await self.db.get_recipe_preview(recipe_id)).description, "Dünn")
        self.assertTrue(await self.db.is_authorized(self.user.id_, recipe_id))

    async def test_update_replaces_children(self):
        recipe_id = await self.db.create_recipe(recipe("Brot", categories=[CategoryEnum.BREAD]), self.user)
        current = await self.db.get_recipe(recipe_id)
        updated = Recipe(**{
            **current.model_dump(),
            "title": "Bauernbrot",
            "categories": [CategoryEnum.VEGETARIAN],
            "ingredients": [Ingredient(name="Roggen", unit=UnitEnum.G, amount=500)],
            "steps": [RecipeStep(order_id=1, step="Alles")],
        })
        await self.db.update_recipe(updated)

        stored = await self.db.get_recipe(recipe_id)
        self.assertEqual(stored.title, "Bauernbrot")
        self.assertEqual(stored.categories, [CategoryEnum.VEGETARIAN])
        self.assertEqual([i.name for i in stored.ingredients], ["Roggen"])
        self.assertEqual([s.step for s in stored.steps], ["Alles"])

    async def test_delete_cascades(self):
        image = await self.db.create_image(b"img")
        recipe_id = await self.db.create_recipe(recipe("Weg", categories=[CategoryEnum.VEGAN], images=[image]), self.user)
        await self.db.delete_recipe(recipe_id)

        with self.assertRaises(NotFoundException):
            await self.db.get_recipe(recipe_id)
        with self.assertRaises(NotFoundException):
            await self.db.get_image(image)
        with self.assertRaises(NotFoundException):
            await self.db.delete_recipe(recipe_id)
        self.assertEqual(await self.db.get_categories(), [])
        counts = await self.db._run_query(
            "SELECT (SELECT COUNT(*) FROM Ingredients), (SELECT COUNT(*) FROM RecipeSteps)"
        )
        self.assertEqual(counts, [(0, 0)])

    async def test_listing_search_filter_and_sort(self):
        await self.db.create_recipe(recipe("Zimtschnecken", "Süß", [CategoryEnum.VEGETARIAN]), self.user)
        await self.db.create_recipe(recipe("Äpfel im Teig", "", [CategoryEnum.VEGAN, CategoryEnum.VEGETARIAN]), self.user)
        await self.db.create_recipe(recipe("brot", "Kruste", [CategoryEnum.BREAD]), self.user)

        titles = lambda listing: [r.title for r in listing]
        by_title = await self.db.get_all_recipes(sort_by=SortByEnum.TITLE, sort_order=SortOrderEnum.ASC)
        # Case and umlauts are ignored, as with the former MariaDB collation.
        self.assertEqual(titles(by_title), ["Äpfel im Teig", "brot", "Zimtschnecken"])
        self.assertEqual(titles(await self.db.get_all_recipes(search_string="SUSS")), ["Zimtschnecken"])
        self.assertEqual(titles(await self.db.get_all_recipes(search_string="apfel")), ["Äpfel im Teig"])
        both = await self.db.get_all_recipes(filter_categories=[CategoryEnum.VEGAN, CategoryEnum.VEGETARIAN])
        self.assertEqual(titles(both), ["Äpfel im Teig"])
        page = await self.db.get_all_recipes(limit=2, page=2, sort_by=SortByEnum.TITLE, sort_order=SortOrderEnum.ASC)
        self.assertEqual(titles(page), ["Zimtschnecken"])

    async def test_unused_images_expire_after_a_day(self):
        fresh = await self.db.create_image(b"fresh")
        old = await self.db.create_image(b"old")
        await self.db._run_query(
            "UPDATE Images SET TimeStamp = datetime('now', '-2 days') WHERE ImageID = ?", (old,)
        )
        await self.db.delete_unused_images()

        self.assertEqual(await self.db.get_image(fresh), b"fresh")
        with self.assertRaises(NotFoundException):
            await self.db.get_image(old)

    async def test_reopening_keeps_data(self):
        recipe_id = await self.db.create_recipe(recipe("Bleibt"), self.user)
        await self.db.close()
        self.db = await SQLiteDatabase.create(str(self.path))
        self.assertEqual((await self.db.get_recipe_preview(recipe_id)).title, "Bleibt")
        with sqlite3.connect(self.path) as conn:
            self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0], "wal")


if __name__ == "__main__":
    unittest.main()

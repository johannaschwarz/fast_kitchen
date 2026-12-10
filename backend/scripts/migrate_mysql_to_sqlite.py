"""Copy the former MariaDB database into a new SQLite file.

One-off migration. Reads the connection settings from assets/config.json and
assets/creds.json (database_ip, database_port, database_user,
database_password, database_name), so run it from backend/:

    pip install mysql-connector-python
    python -m scripts.migrate_mysql_to_sqlite path/to/fastkitchen.sqlite3

The target must not exist yet. Ids are kept, the AUTO_INCREMENT counters carry
over (so ids of deleted rows are not reused), timestamps are converted to UTC,
and the copy is checked against the source before the script reports success.
"""

import argparse
import hashlib
import json
import sqlite3
import sys
from pathlib import Path

import mysql.connector

from db.database import SCHEMA

# Parents before children, so the copy reads naturally; foreign keys are
# checked once at the end anyway.
TABLES = {
    "Users": ["UserID", "Username", "Password", "IsAdmin", "Disabled"],
    "Images": ["ImageID", "RecipeID", "StepID", "Image", "TimeStamp"],
    "Recipes": [
        "RecipeID", "Title", "Description", "CookingTime", "CoverImage",
        "Portions", "UserID", "Clicks", "CreationTimeStamp",
    ],
    "RecipeSteps": ["StepID", "RecipeID", "OrderID", "Step"],
    "Categories": ["RecipeID", "Category"],
    "Ingredients": [
        "IngredientID", "RecipeID", "Ingredient", "Unit", "Amount", "IngredientGroup",
    ],
}
# MariaDB FLOAT columns are single precision; keep the digits they hold.
SINGLE_PRECISION = {("Ingredients", "Amount"), ("Recipes", "Portions")}
PRIMARY_KEYS = {
    "Users": "UserID", "Images": "ImageID", "Recipes": "RecipeID",
    "RecipeSteps": "StepID", "Ingredients": "IngredientID",
}


def convert(table, column, value):
    if value is None:
        return None
    if hasattr(value, "strftime"):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, (bytes, bytearray)):
        return sqlite3.Binary(bytes(value))
    if (table, column) in SINGLE_PRECISION:
        return float(f"{float(value):.7g}")
    return value


def connect_mysql():
    with open("assets/config.json", encoding="utf-8") as f:
        config = json.load(f)
    with open("assets/creds.json", encoding="utf-8") as f:
        creds = json.load(f)
    conn = mysql.connector.connect(
        host=config["database_ip"],
        port=int(config["database_port"]),
        user=creds["database_user"],
        password=creds["database_password"],
        database=creds["database_name"],
        connection_timeout=10,
    )
    cursor = conn.cursor()
    # TIMESTAMP columns come back in the session time zone.
    cursor.execute("SET time_zone = '+00:00'")
    # One consistent snapshot across all tables.
    cursor.execute("START TRANSACTION WITH CONSISTENT SNAPSHOT")
    return conn, cursor


def image_digest(rows):
    digest = hashlib.sha256()
    for image_id, image in rows:
        digest.update(str(image_id).encode())
        digest.update(bytes(image))
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("target", type=Path)
    target = parser.parse_args().target
    if target.exists():
        print(f"{target} exists already; choose a new path.", file=sys.stderr)
        sys.exit(2)

    source, cursor = connect_mysql()
    sqlite = sqlite3.connect(target, isolation_level=None)
    complete = False
    try:
        sqlite.execute("PRAGMA journal_mode = WAL")
        sqlite.executescript(SCHEMA)
        sqlite.execute("PRAGMA foreign_keys = OFF")
        sqlite.execute("BEGIN")
        for table, columns in TABLES.items():
            cursor.execute(f"SELECT {', '.join(columns)} FROM {table}")
            rows = [
                tuple(convert(table, column, value) for column, value in zip(columns, row))
                for row in cursor.fetchall()
            ]
            placeholders = ", ".join("?" * len(columns))
            sqlite.executemany(
                f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({placeholders})", rows
            )
            print(f"{table}: {len(rows)} rows")

        cursor.execute(
            "SELECT TABLE_NAME, AUTO_INCREMENT FROM information_schema.TABLES "
            "WHERE TABLE_SCHEMA = DATABASE() AND AUTO_INCREMENT IS NOT NULL"
        )
        for table, next_id in cursor.fetchall():
            if table in PRIMARY_KEYS:
                sqlite.execute(
                    "UPDATE sqlite_sequence SET seq = max(seq, ?) WHERE name = ?",
                    (next_id - 1, table),
                )
                sqlite.execute(
                    "INSERT INTO sqlite_sequence (name, seq) SELECT ?, ? "
                    "WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = ?)",
                    (table, next_id - 1, table),
                )
        sqlite.execute("COMMIT")

        # Check the copy against the source.
        problems = []
        for table in TABLES:
            cursor.execute(f"SELECT COUNT(*) FROM {table}")
            expected = cursor.fetchone()[0]
            actual = sqlite.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            if expected != actual:
                problems.append(f"{table}: {expected} rows in MariaDB, {actual} in SQLite")
        cursor.execute("SELECT ImageID, Image FROM Images ORDER BY ImageID")
        if image_digest(cursor.fetchall()) != image_digest(
            sqlite.execute("SELECT ImageID, Image FROM Images ORDER BY ImageID")
        ):
            problems.append("Image bytes differ")
        if violations := sqlite.execute("PRAGMA foreign_key_check").fetchall():
            problems.append(f"Foreign key violations: {violations[:10]}")
        if (integrity := sqlite.execute("PRAGMA integrity_check").fetchone()[0]) != "ok":
            problems.append(f"Integrity check: {integrity}")
        if problems:
            sys.exit("Migration check failed:\n" + "\n".join(problems))
        sqlite.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        complete = True
        print(f"Copied and checked: {target}")
    finally:
        sqlite.close()
        source.close()
        if not complete:
            # This run created the file; leave no half-written database behind.
            for path in (target, Path(f"{target}-wal"), Path(f"{target}-shm")):
                path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()

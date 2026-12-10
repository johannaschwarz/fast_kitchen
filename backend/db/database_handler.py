from db.database import SQLiteDatabase

_db: SQLiteDatabase | None = None


async def init_database() -> None:
    """Open the shared database (call once at app startup)."""
    global _db
    if _db is None:
        _db = await SQLiteDatabase.create()


async def shutdown_database() -> None:
    """Close the shared database (call once at app shutdown)."""
    global _db
    if _db is not None:
        await _db.close()
        _db = None


def _require_database() -> SQLiteDatabase:
    if _db is None:
        raise RuntimeError("Database is not initialized")
    return _db


class AsyncDatabaseContextManager:
    """Async context manager that yields the shared database instance."""

    async def __aenter__(self) -> SQLiteDatabase:
        return _require_database()

    async def __aexit__(self, exc_type, exc_val, exc_tb) -> None:
        pass


async def get_database_connection():
    yield _require_database()

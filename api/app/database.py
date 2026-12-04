import sqlite3

from app.config import DB_PATH


def db() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def initialize_database() -> None:
    with db() as connection:
        connection.execute(
            """CREATE TABLE IF NOT EXISTS users(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL UNIQUE,
                pw_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'member'
            )"""
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS songs(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                lang TEXT NOT NULL DEFAULT 'te',
                body TEXT NOT NULL
            )"""
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS attendance(
                room TEXT NOT NULL, day TEXT NOT NULL, key TEXT NOT NULL,
                name TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL,
                PRIMARY KEY(room, day, key)
            )"""
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS prayers(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL DEFAULT '',
                text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                done INTEGER NOT NULL DEFAULT 0
            )"""
        )
        connection.execute(
            "CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL)"
        )
        connection.execute(
            "CREATE TABLE IF NOT EXISTS meetings(room TEXT PRIMARY KEY, passcode TEXT NOT NULL)"
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS login_events(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                device TEXT NOT NULL,
                logged_at TEXT NOT NULL
            )"""
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS scheduled_meetings(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                room TEXT NOT NULL UNIQUE,
                passcode TEXT NOT NULL,
                starts_at TEXT NOT NULL,
                duration_minutes INTEGER NOT NULL DEFAULT 60,
                created_by INTEGER NOT NULL
            )"""
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS room_states(
                room TEXT PRIMARY KEY,
                locked INTEGER NOT NULL DEFAULT 0,
                waiting INTEGER NOT NULL DEFAULT 0,
                recording INTEGER NOT NULL DEFAULT 0,
                mics_locked INTEGER NOT NULL DEFAULT 0,
                spotlight TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )"""
        )

        user_columns = {
            row["name"] for row in connection.execute("PRAGMA table_info(users)").fetchall()
        }
        if "approved" not in user_columns:
            connection.execute(
                "ALTER TABLE users ADD COLUMN approved INTEGER NOT NULL DEFAULT 1"
            )
        if "must_change_password" not in user_columns:
            connection.execute(
                """ALTER TABLE users ADD COLUMN
                must_change_password INTEGER NOT NULL DEFAULT 0"""
            )

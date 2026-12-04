"""Create a consistent SQLite backup without stopping the API."""

import datetime as dt
import os
import sqlite3
from pathlib import Path

from app.config import DB_PATH


def main() -> None:
    source = Path(DB_PATH).resolve()
    if not source.is_file():
        raise SystemExit(f"Database not found: {source}")
    backup_dir = Path(os.getenv("BACKUP_DIR", source.parent / "backups")).resolve()
    backup_dir.mkdir(parents=True, exist_ok=True)
    destination = backup_dir / f"srwc-{dt.datetime.now().strftime('%Y%m%d-%H%M%S')}.db"
    with sqlite3.connect(source) as src, sqlite3.connect(destination) as dst:
        src.backup(dst)
    print(f"Backup created: {destination}")


if __name__ == "__main__":
    main()

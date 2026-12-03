import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_path = tmp_path / "test.db"
    monkeypatch.setenv("DB_PATH", str(db_path))
    monkeypatch.setenv("SESSION_SECRET", "test-session-secret-at-least-32-characters")
    monkeypatch.setenv("MAIN_PASSCODE", "1234")

    import app.config as config
    import app.database as database
    import main

    monkeypatch.setattr(config, "DB_PATH", str(db_path))
    monkeypatch.setattr(database, "DB_PATH", str(db_path))

    database.initialize_database()
    main.room_state.clear()
    main.pending.clear()
    main.granted.clear()
    main.fails.clear()

    with TestClient(main.app) as test_client:
        yield test_client

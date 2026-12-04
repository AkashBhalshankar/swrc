# SRWC local dev

Recommended: start the full local stack with one command:

`powershell -ExecutionPolicy Bypass -File .\run-local.ps1`

Logs are written to `.logs/`. The launcher keeps already-running services and starts only missing ones.

Or run each service manually:

Run each in its own terminal:

1. LiveKit: `powershell livekit\run.ps1`  (dev keys devkey/secret, ws://localhost:7880)
2. API: `cd api; .\.venv\Scripts\uvicorn main:app --reload --port 8000`
3. Web: `cd web; npm run dev`  -> http://localhost:3000

Accounts: the first signup becomes admin. Later signups remain pending until an admin approves them and assigns a role from the Administration tab. Guests join via `/join/<meeting-id>` with name + passcode (main service: `/join/srwc-main`, passcode `1234`, set `MAIN_PASSCODE` in `api/.env`).
Phone on same Wi-Fi: camera needs HTTPS or localhost, so test phone later with a tunnel/HTTPS.

## Project structure

- `api/main.py`: FastAPI routes and LiveKit orchestration.
- `api/app/config.py`: environment configuration.
- `api/app/database.py`: SQLite connection, schema, and migrations.
- `api/app/schemas.py`: API request models.
- `web/src/components/dashboard/`: dashboard feature modules.
- `web/src/components/Meeting.tsx`: in-meeting experience.
- `run-local.ps1`: one-command local stack launcher.

## Recording (needs LiveKit Egress)
The Record button calls LiveKit Egress, which only runs in Docker (not on plain Windows) and needs Redis shared with livekit-server.
Set it up when hosting: add `redis:` to the livekit config, run the `livekit/egress` container with `/out` mounted. Files land in `/out/<room>-<time>.mp4`.
Until then the button shows "Recording service unavailable".

## First-time setup
- LiveKit binary: download `livekit_<ver>_windows_amd64.zip` from https://github.com/livekit/livekit/releases and unzip into `livekit/`.
- API: `cd api; python -m venv .venv; .\.venv\Scripts\pip install -r requirements.txt`
- Web: `cd web; npm install`
- Copy `api/.env.example` to `api/.env`, then replace `SESSION_SECRET` with at least 32 random characters.

## API tests
Run the FastAPI test suite from the project root:

`cd api; .\.venv\Scripts\python.exe -m pytest -q`

## Production checklist

- Set `ENVIRONMENT=production`; startup will reject default secrets, insecure LiveKit URLs, weak main passcodes, and non-HTTPS origins.
- Use a trusted HTTPS certificate and configure LiveKit TURN/TLS before allowing public traffic.
- Set `ALLOWED_ORIGINS` to the exact public HTTPS web origin.
- Back up SQLite with `cd api; .\.venv\Scripts\python.exe backup.py`; backups are written to `api/backups/` by default.
- Monitor `/api/health/ready`; it verifies that the API and database are ready.
- Inform participants before recording and define who can access and delete recordings.

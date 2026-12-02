# SRWC local dev

Run each in its own terminal:

1. LiveKit: `powershell livekit\run.ps1`  (dev keys devkey/secret, ws://localhost:7880)
2. API: `cd api; .\.venv\Scripts\uvicorn main:app --reload --port 8000`
3. Web: `cd web; npm run dev`  -> http://localhost:3000

Accounts: the first signup becomes admin; admin assigns roles (pastor, singer, lyrics) in the lobby. Guests join via `/join/<meeting-id>` with name + passcode (main service: `/join/srwc-main`, passcode `1234`, set `MAIN_PASSCODE` in `api/.env`).
Phone on same Wi-Fi: camera needs HTTPS or localhost, so test phone later with a tunnel/HTTPS.

## Recording (needs LiveKit Egress)
The Record button calls LiveKit Egress, which only runs in Docker (not on plain Windows) and needs Redis shared with livekit-server.
Set it up when hosting: add `redis:` to the livekit config, run the `livekit/egress` container with `/out` mounted. Files land in `/out/<room>-<time>.mp4`.
Until then the button shows "Recording service unavailable".

## First-time setup
- LiveKit binary: download `livekit_<ver>_windows_amd64.zip` from https://github.com/livekit/livekit/releases and unzip into `livekit/`.
- API: `cd api; python -m venv .venv; .\.venv\Scripts\pip install fastapi "uvicorn[standard]" livekit-api python-dotenv`
- Web: `cd web; npm install`

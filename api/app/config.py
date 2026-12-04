import os

from dotenv import load_dotenv

load_dotenv()

ENVIRONMENT = os.getenv("ENVIRONMENT", "development").strip().lower()
LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY", "devkey")
# LiveKit's built-in --dev server uses this exact development secret.
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "secret")
LIVEKIT_URL = os.getenv("LIVEKIT_URL", "ws://localhost:7880")
MAIN_ROOM = os.getenv("MAIN_ROOM", "srwc-main")
MAIN_PASSCODE = os.getenv("MAIN_PASSCODE", "1234")
SESSION_SECRET = os.getenv(
    "SESSION_SECRET",
    "dev-session-secret-change-me-32-characters",
)
DB_PATH = os.getenv("DB_PATH", os.path.join(os.path.dirname(__file__), "..", "srwc.db"))
UPI_ID = os.getenv("UPI_ID", "srwc@upi")
ALLOWED_ORIGINS = tuple(
    origin.strip()
    for origin in os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
    ).split(",")
    if origin.strip()
)

if ENVIRONMENT == "production":
    problems = []
    if len(SESSION_SECRET) < 32 or SESSION_SECRET.startswith("dev-"):
        problems.append("SESSION_SECRET must be a unique 32+ character value")
    if LIVEKIT_API_KEY == "devkey" or LIVEKIT_API_SECRET == "secret":
        problems.append("LiveKit development credentials are not allowed")
    if not LIVEKIT_URL.startswith("wss://"):
        problems.append("LIVEKIT_URL must use wss://")
    if len(MAIN_PASSCODE) < 6 or MAIN_PASSCODE == "1234":
        problems.append("MAIN_PASSCODE must be a non-default value with 6+ characters")
    if not ALLOWED_ORIGINS or any(origin.startswith("http://") for origin in ALLOWED_ORIGINS):
        problems.append("ALLOWED_ORIGINS must contain production HTTPS origins")
    if problems:
        raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))

ROLES = ("admin", "pastor", "singer", "lyrics", "member")
STAFF_ROLES = ("admin", "pastor", "singer", "lyrics")

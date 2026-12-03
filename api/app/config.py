import os

from dotenv import load_dotenv

load_dotenv()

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

ROLES = ("admin", "pastor", "singer", "lyrics", "member")
STAFF_ROLES = ("admin", "pastor", "singer", "lyrics")

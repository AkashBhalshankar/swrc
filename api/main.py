import datetime as dt
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time

import jwt as pyjwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from livekit import api
from pydantic import BaseModel

load_dotenv()

LK_KEY = os.getenv("LIVEKIT_API_KEY", "devkey")
LK_SECRET = os.getenv("LIVEKIT_API_SECRET", "secret")
LK_URL = os.getenv("LIVEKIT_URL", "ws://localhost:7880")
MAIN_ROOM = os.getenv("MAIN_ROOM", "srwc-main")
MAIN_PASSCODE = os.getenv("MAIN_PASSCODE", "1234")
SESSION_SECRET = os.getenv("SESSION_SECRET", "dev-session-secret-change-me")
DB_PATH = os.getenv("DB_PATH", os.path.join(os.path.dirname(__file__), "srwc.db"))
ROLES = ("admin", "pastor", "singer", "lyrics", "member")

def db() -> sqlite3.Connection:
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    return c


with db() as _c:
    _c.execute(
        """CREATE TABLE IF NOT EXISTS users(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            phone TEXT NOT NULL UNIQUE,
            pw_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'member'
        )"""
    )
    _c.execute(
        """CREATE TABLE IF NOT EXISTS songs(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            lang TEXT NOT NULL DEFAULT 'te',
            body TEXT NOT NULL
        )"""
    )
    _c.execute(
        """CREATE TABLE IF NOT EXISTS attendance(
            room TEXT NOT NULL, day TEXT NOT NULL, key TEXT NOT NULL,
            name TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL,
            PRIMARY KEY(room, day, key)
        )"""
    )
    _c.execute(
        """CREATE TABLE IF NOT EXISTS prayers(
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL DEFAULT '',
            text TEXT NOT NULL,
            created_at TEXT NOT NULL,
            done INTEGER NOT NULL DEFAULT 0
        )"""
    )
    _c.execute("CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    _c.execute(
        "CREATE TABLE IF NOT EXISTS meetings(room TEXT PRIMARY KEY, passcode TEXT NOT NULL)"
    )


def room_passcode(room: str) -> str | None:
    if room == MAIN_ROOM:
        return MAIN_PASSCODE
    with db() as c:
        r = c.execute("SELECT passcode FROM meetings WHERE room=?", (room,)).fetchone()
    return r["passcode"] if r else None


# --- brute-force protection (in memory) ---
MAX_FAILS = 5
LOCK_SECONDS = 600
fails: dict[str, list[float]] = {}


def client_ip(request: Request) -> str:
    # Behind Caddy, the real IP arrives in X-Forwarded-For.
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() or (request.client.host if request.client else "?")


def check_limit(key: str) -> None:
    now = time.time()
    recent = [t for t in fails.get(key, []) if now - t < LOCK_SECONDS]
    fails[key] = recent
    if len(recent) >= MAX_FAILS:
        wait = int(LOCK_SECONDS - (now - recent[0])) // 60 + 1
        raise HTTPException(429, f"Too many wrong attempts. Try again in {wait} min.")


def record_fail(key: str) -> None:
    fails.setdefault(key, []).append(time.time())


def hash_pw(pw: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    h = hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1)
    return salt.hex() + ":" + h.hex()


def check_pw(pw: str, stored: str) -> bool:
    salt_hex, h_hex = stored.split(":")
    h = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt_hex), n=2**14, r=8, p=1)
    return hmac.compare_digest(h.hex(), h_hex)


def make_session(uid: int) -> str:
    exp = dt.datetime.now(dt.timezone.utc) + dt.timedelta(days=30)
    return pyjwt.encode({"uid": uid, "exp": exp}, SESSION_SECRET, algorithm="HS256")


def current_user(authorization: str = Header(default="")) -> sqlite3.Row:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Login required")
    try:
        uid = pyjwt.decode(authorization[7:], SESSION_SECRET, algorithms=["HS256"])["uid"]
    except pyjwt.PyJWTError:
        raise HTTPException(401, "Session expired")
    with db() as c:
        u = c.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()
    if not u:
        raise HTTPException(401, "Login required")
    return u


def admin_user(u: sqlite3.Row = Depends(current_user)) -> sqlite3.Row:
    if u["role"] != "admin":
        raise HTTPException(403, "Admin only")
    return u


def staff_user(u: sqlite3.Row = Depends(current_user)) -> sqlite3.Row:
    if u["role"] not in ("admin", "lyrics"):
        raise HTTPException(403, "Lyrics team only")
    return u


def user_out(u: sqlite3.Row) -> dict:
    return {"id": u["id"], "name": u["name"], "phone": u["phone"], "role": u["role"]}


app = FastAPI(title="SRWC Meeting API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class SignupReq(BaseModel):
    name: str
    phone: str
    password: str


class LoginReq(BaseModel):
    phone: str
    password: str


class TokenReq(BaseModel):
    passcode: str = ""
    room: str | None = None
    name: str = ""  # guests only


class NewMeetingReq(BaseModel):
    passcode: str = ""


class RoleReq(BaseModel):
    role: str


class HostReq(BaseModel):
    room: str
    identity: str | None = None


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/signup")
def signup(req: SignupReq):
    name, phone = req.name.strip(), req.phone.strip()
    if not name or len(phone) < 5:
        raise HTTPException(400, "Name and phone required")
    if len(req.password) < 6:
        raise HTTPException(400, "Password must be 6+ characters")
    with db() as c:
        first = c.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
        try:
            cur = c.execute(
                "INSERT INTO users(name,phone,pw_hash,role) VALUES(?,?,?,?)",
                (name, phone, hash_pw(req.password), "admin" if first else "member"),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Phone already registered")
        u = c.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
    return {"session": make_session(u["id"]), "user": user_out(u)}


@app.post("/api/login")
def login(req: LoginReq, request: Request):
    key = f"login:{client_ip(request)}:{req.phone.strip()}"
    check_limit(key)
    with db() as c:
        u = c.execute("SELECT * FROM users WHERE phone=?", (req.phone.strip(),)).fetchone()
    if not u or not check_pw(req.password, u["pw_hash"]):
        record_fail(key)
        raise HTTPException(401, "Wrong phone or password")
    fails.pop(key, None)
    return {"session": make_session(u["id"]), "user": user_out(u)}


@app.get("/api/me")
def me(u: sqlite3.Row = Depends(current_user)):
    return user_out(u)


def optional_user(authorization: str = Header(default="")) -> sqlite3.Row | None:
    if not authorization.startswith("Bearer "):
        return None
    try:
        return current_user(authorization)
    except HTTPException:
        return None


@app.get("/api/rooms/{room}")
def room_info(room: str):
    if room_passcode(room) is None:
        raise HTTPException(404, "Meeting not found")
    return {"room": room}


STAFF = ("admin", "pastor", "singer", "lyrics")
room_state: dict[str, dict] = {}  # room -> {"locked": bool, "waiting": bool}
pending: dict[str, dict] = {}  # request id -> waiting-room entry


def state_of(room: str) -> dict:
    return room_state.setdefault(room, {"locked": False, "waiting": False, "recording": False, "mics_locked": False})


def ist_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=5, minutes=30)


granted: dict[str, set[str]] = {}  # room -> identities allowed to use the mic


def mic_allowed(room: str, identity: str, role: str) -> bool:
    return (
        role in STAFF
        or not state_of(room)["mics_locked"]
        or identity in granted.get(room, set())
    )


def mint(room: str, identity: str, name: str, role: str) -> dict:
    sources = ["camera", "microphone", "screen_share", "screen_share_audio"]
    if not mic_allowed(room, identity, role):
        sources = ["camera"]
    jwt = (
        api.AccessToken(LK_KEY, LK_SECRET)
        .with_identity(identity)
        .with_name(name)
        .with_metadata(role)
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=room,
                can_subscribe=True,
                can_publish=True,
                can_publish_data=True,
                can_publish_sources=sources,
                room_admin=role == "admin",
                room_record=role == "admin",
                can_update_own_metadata=True,
            )
        )
        .with_ttl(dt.timedelta(hours=8))
        .to_jwt()
    )
    if "__b" in room:
        return {"token": jwt, "url": LK_URL, "room": room, "role": role}
    now = ist_now()
    key = identity if not identity.startswith("member:g") else "g:" + name.lower()
    with db() as c:
        c.execute(
            "INSERT OR IGNORE INTO attendance(room,day,key,name,role,joined_at) VALUES(?,?,?,?,?,?)",
            (room, now.strftime("%Y-%m-%d"), key, name, role, now.strftime("%H:%M")),
        )
    return {"token": jwt, "url": LK_URL, "room": room, "role": role}


@app.post("/api/token")
def token(req: TokenReq, request: Request, u: sqlite3.Row | None = Depends(optional_user)):
    room = req.room or MAIN_ROOM
    key = f"pass:{client_ip(request)}:{room}"
    expected = room_passcode(room)
    if expected is None:
        raise HTTPException(404, "Meeting not found")
    # Logged-in members skip the passcode for the main service only.
    if not (u and room == MAIN_ROOM):
        check_limit(key)
        if not secrets.compare_digest(req.passcode, expected):
            record_fail(key)
            raise HTTPException(403, "Wrong passcode")
        fails.pop(key, None)
    if u:
        role = u["role"]
        identity, name = f"{role}:u{u['id']}", u["name"]
    else:
        name = req.name.strip()
        if not name:
            raise HTTPException(400, "Name required")
        role = "member"
        identity = f"member:g{secrets.token_hex(4)}"
    st = state_of(room)
    if role not in STAFF:
        if st["locked"]:
            raise HTTPException(403, "Meeting is locked by the host")
        if st["waiting"]:
            rid = secrets.token_urlsafe(8)
            pending[rid] = {
                "room": room, "name": name, "identity": identity,
                "role": role, "status": "waiting",
            }
            return {"pending": rid}
    return mint(room, identity, name, role)


@app.get("/api/wait/{rid}")
def wait_status(rid: str):
    p = pending.get(rid)
    if not p:
        raise HTTPException(404, "Request expired")
    if p["status"] == "admitted":
        pending.pop(rid, None)
        return {"status": "admitted", **mint(p["room"], p["identity"], p["name"], p["role"])}
    if p["status"] == "denied":
        pending.pop(rid, None)
        return {"status": "denied"}
    return {"status": "waiting"}


class SettingsReq(BaseModel):
    room: str
    locked: bool | None = None
    waiting: bool | None = None


class AdmitReq(BaseModel):
    rid: str
    allow: bool


@app.post("/api/host/settings")
async def host_settings(req: SettingsReq, _: sqlite3.Row = Depends(admin_user)):
    st = state_of(req.room)
    if req.locked is not None:
        st["locked"] = req.locked
    if req.waiting is not None:
        st["waiting"] = req.waiting
        if not req.waiting:  # admit everyone still queued
            for p in pending.values():
                if p["room"] == req.room and p["status"] == "waiting":
                    p["status"] = "admitted"
    lk = lk_client()
    try:
        await lk.room.update_room_metadata(
            api.UpdateRoomMetadataRequest(room=req.room, metadata=json.dumps(st))
        )
    except Exception:
        pass  # room may not exist yet
    finally:
        await lk.aclose()
    return st


@app.get("/api/host/waiting")
def host_waiting(room: str, _: sqlite3.Row = Depends(admin_user)):
    return [
        {"rid": rid, "name": p["name"]}
        for rid, p in pending.items()
        if p["room"] == room and p["status"] == "waiting"
    ]


@app.post("/api/host/admit")
def host_admit(req: AdmitReq, _: sqlite3.Row = Depends(admin_user)):
    p = pending.get(req.rid)
    if not p:
        raise HTTPException(404, "Request expired")
    p["status"] = "admitted" if req.allow else "denied"
    return {"ok": True}


@app.get("/api/attendance")
def attendance(day: str = "", _: sqlite3.Row = Depends(admin_user)):
    day = day or ist_now().strftime("%Y-%m-%d")
    with db() as c:
        rows = c.execute(
            "SELECT room,name,role,joined_at FROM attendance WHERE day=? ORDER BY room, joined_at",
            (day,),
        ).fetchall()
    return {"day": day, "rows": [dict(r) for r in rows]}


@app.post("/api/meetings/new")
def new_meeting(req: NewMeetingReq, _: sqlite3.Row = Depends(admin_user)):
    room = "m-" + secrets.token_urlsafe(6)
    passcode = req.passcode.strip() or f"{secrets.randbelow(10000):04d}"
    with db() as c:
        c.execute("INSERT INTO meetings(room,passcode) VALUES(?,?)", (room, passcode))
    return {"room": room, "passcode": passcode}


@app.get("/api/users")
def users(_: sqlite3.Row = Depends(admin_user)):
    with db() as c:
        rows = c.execute("SELECT * FROM users ORDER BY id").fetchall()
    return [user_out(r) for r in rows]


@app.post("/api/users/{uid}/role")
def set_role(uid: int, req: RoleReq, a: sqlite3.Row = Depends(admin_user)):
    if req.role not in ROLES:
        raise HTTPException(400, "Bad role")
    if uid == a["id"] and req.role != "admin":
        raise HTTPException(400, "Cannot demote yourself")
    with db() as c:
        c.execute("UPDATE users SET role=? WHERE id=?", (req.role, uid))
    return {"ok": True}


def lk_client() -> api.LiveKitAPI:
    return api.LiveKitAPI(LK_URL.replace("ws", "http", 1), LK_KEY, LK_SECRET)


@app.post("/api/host/mute-all")
async def mute_all(req: HostReq, _: sqlite3.Row = Depends(admin_user)):
    lk = lk_client()
    try:
        res = await lk.room.list_participants(api.ListParticipantsRequest(room=req.room))
        for p in res.participants:
            if p.identity.split(":")[0] in ("admin", "pastor", "singer"):
                continue
            for t in p.tracks:
                if t.type == 0 and not t.muted:
                    await lk.room.mute_published_track(
                        api.MuteRoomTrackRequest(
                            room=req.room, identity=p.identity, track_sid=t.sid, muted=True
                        )
                    )
    finally:
        await lk.aclose()
    return {"ok": True}


@app.post("/api/host/remove")
async def remove(req: HostReq, _: sqlite3.Row = Depends(admin_user)):
    if not req.identity:
        raise HTTPException(400, "identity required")
    lk = lk_client()
    try:
        await lk.room.remove_participant(
            api.RoomParticipantIdentity(room=req.room, identity=req.identity)
        )
    finally:
        await lk.aclose()
    return {"ok": True}


class SongReq(BaseModel):
    title: str
    lang: str = "te"
    body: str


@app.get("/api/songs")
def songs(_: sqlite3.Row = Depends(staff_user)):
    with db() as c:
        rows = c.execute("SELECT * FROM songs ORDER BY title").fetchall()
    return [dict(r) for r in rows]


@app.post("/api/songs")
def add_song(req: SongReq, _: sqlite3.Row = Depends(staff_user)):
    if not req.title.strip() or not req.body.strip():
        raise HTTPException(400, "Title and lyrics required")
    with db() as c:
        c.execute(
            "INSERT INTO songs(title,lang,body) VALUES(?,?,?)",
            (req.title.strip(), req.lang, req.body.strip()),
        )
    return {"ok": True}


@app.delete("/api/songs/{sid}")
def del_song(sid: int, _: sqlite3.Row = Depends(staff_user)):
    with db() as c:
        c.execute("DELETE FROM songs WHERE id=?", (sid,))
    return {"ok": True}


class AnnounceReq(BaseModel):
    text: str = ""


@app.get("/api/announcement")
def get_announcement():
    with db() as c:
        r = c.execute("SELECT value FROM kv WHERE key='announcement'").fetchone()
    return {"text": r["value"] if r else ""}


@app.post("/api/announcement")
def set_announcement(req: AnnounceReq, _: sqlite3.Row = Depends(admin_user)):
    text = req.text.strip()[:300]
    with db() as c:
        if text:
            c.execute("INSERT OR REPLACE INTO kv(key,value) VALUES('announcement',?)", (text,))
        else:
            c.execute("DELETE FROM kv WHERE key='announcement'")
    return {"text": text}


egress_ids: dict[str, str] = {}


class RecordReq(BaseModel):
    room: str
    on: bool


@app.post("/api/host/record")
async def host_record(req: RecordReq, _: sqlite3.Row = Depends(admin_user)):
    st = state_of(req.room)
    lk = lk_client()
    try:
        if req.on:
            if st["recording"]:
                return st
            try:
                info = await lk.egress.start_room_composite_egress(
                    api.RoomCompositeEgressRequest(
                        room_name=req.room,
                        layout="speaker",
                        file_outputs=[
                            api.EncodedFileOutput(
                                file_type=api.EncodedFileType.MP4,
                                filepath="/out/{room_name}-{time}.mp4",
                            )
                        ],
                    )
                )
            except Exception as e:
                raise HTTPException(502, f"Recording service unavailable: {e}")
            egress_ids[req.room] = info.egress_id
            st["recording"] = True
        else:
            eid = egress_ids.pop(req.room, None)
            if eid:
                try:
                    await lk.egress.stop_egress(api.StopEgressRequest(egress_id=eid))
                except Exception:
                    pass
            st["recording"] = False
        try:
            await lk.room.update_room_metadata(
                api.UpdateRoomMetadataRequest(room=req.room, metadata=json.dumps(st))
            )
        except Exception:
            pass
    finally:
        await lk.aclose()
    return st


def perm(mic: bool) -> api.ParticipantPermission:
    src = [api.TrackSource.CAMERA, api.TrackSource.SCREEN_SHARE, api.TrackSource.SCREEN_SHARE_AUDIO]
    if mic:
        src.append(api.TrackSource.MICROPHONE)
    return api.ParticipantPermission(
        can_subscribe=True, can_publish=True, can_publish_data=True, can_publish_sources=src
    )


async def mute_audio(lk, room: str, p) -> None:
    for t in p.tracks:
        if t.type == 0 and not t.muted:
            await lk.room.mute_published_track(
                api.MuteRoomTrackRequest(room=room, identity=p.identity, track_sid=t.sid, muted=True)
            )


class MicsReq(BaseModel):
    room: str
    locked: bool


class SpeakReq(BaseModel):
    room: str
    identity: str
    allow: bool


@app.post("/api/host/mics")
async def host_mics(req: MicsReq, _: sqlite3.Row = Depends(admin_user)):
    st = state_of(req.room)
    st["mics_locked"] = req.locked
    granted.pop(req.room, None)
    lk = lk_client()
    try:
        try:
            res = await lk.room.list_participants(api.ListParticipantsRequest(room=req.room))
            for p in res.participants:
                if p.identity.split(":")[0] in STAFF:
                    continue
                await lk.room.update_participant(
                    api.UpdateParticipantRequest(
                        room=req.room, identity=p.identity, permission=perm(not req.locked)
                    )
                )
                if req.locked:
                    await mute_audio(lk, req.room, p)
            await lk.room.update_room_metadata(
                api.UpdateRoomMetadataRequest(room=req.room, metadata=json.dumps(st))
            )
        except Exception:
            pass  # room may be empty
    finally:
        await lk.aclose()
    return st


@app.post("/api/host/speak")
async def host_speak(req: SpeakReq, _: sqlite3.Row = Depends(admin_user)):
    g = granted.setdefault(req.room, set())
    lk = lk_client()
    try:
        if req.allow:
            g.add(req.identity)
            await lk.room.update_participant(
                api.UpdateParticipantRequest(
                    room=req.room,
                    identity=req.identity,
                    permission=perm(True),
                    attributes={"hand": "0"},
                )
            )
        else:
            g.discard(req.identity)
            await lk.room.update_participant(
                api.UpdateParticipantRequest(
                    room=req.room, identity=req.identity, permission=perm(False)
                )
            )
            res = await lk.room.list_participants(api.ListParticipantsRequest(room=req.room))
            for p in res.participants:
                if p.identity == req.identity:
                    await mute_audio(lk, req.room, p)
    finally:
        await lk.aclose()
    return {"ok": True}


def clergy_user(u: sqlite3.Row = Depends(current_user)) -> sqlite3.Row:
    if u["role"] not in ("admin", "pastor"):
        raise HTTPException(403, "Pastor or admin only")
    return u


class PrayerReq(BaseModel):
    name: str = ""
    text: str


@app.post("/api/prayers")
def add_prayer(req: PrayerReq, request: Request):
    text = req.text.strip()[:500]
    if not text:
        raise HTTPException(400, "Write your prayer request")
    key = f"prayer:{client_ip(request)}"
    check_limit(key)  # max 5 per 10 min per address
    record_fail(key)
    with db() as c:
        c.execute(
            "INSERT INTO prayers(name,text,created_at) VALUES(?,?,?)",
            (req.name.strip()[:60], text, ist_now().strftime("%Y-%m-%d %H:%M")),
        )
    return {"ok": True}


@app.get("/api/prayers")
def list_prayers(_: sqlite3.Row = Depends(clergy_user)):
    with db() as c:
        rows = c.execute("SELECT * FROM prayers ORDER BY done, id DESC LIMIT 200").fetchall()
    return [dict(r) for r in rows]


@app.post("/api/prayers/{pid}/done")
def prayer_done(pid: int, _: sqlite3.Row = Depends(clergy_user)):
    with db() as c:
        c.execute("UPDATE prayers SET done=1 WHERE id=?", (pid,))
    return {"ok": True}


@app.delete("/api/prayers/{pid}")
def prayer_delete(pid: int, _: sqlite3.Row = Depends(clergy_user)):
    with db() as c:
        c.execute("DELETE FROM prayers WHERE id=?", (pid,))
    return {"ok": True}


class UpiReq(BaseModel):
    upi_id: str


@app.get("/api/upi")
def get_upi():
    with db() as c:
        r = c.execute("SELECT value FROM kv WHERE key='upi_id'").fetchone()
    return {"upi_id": r["value"] if r else os.getenv("UPI_ID", "srwc@upi")}  # placeholder


@app.post("/api/upi")
def set_upi(req: UpiReq, _: sqlite3.Row = Depends(admin_user)):
    v = req.upi_id.strip()
    if "@" not in v or len(v) > 80 or " " in v:
        raise HTTPException(400, "Enter a valid UPI ID like name@bank")
    with db() as c:
        c.execute("INSERT OR REPLACE INTO kv(key,value) VALUES('upi_id',?)", (v,))
    return {"upi_id": v}


# --- polls (one per room, in memory). Auth = the LiveKit token the client already holds. ---
polls: dict[str, dict] = {}
poll_seq = 0


class LkIdentity:
    def __init__(self, identity: str, room: str):
        self.identity, self.room = identity, room
        self.role = identity.split(":")[0]
        self.name = ""
        self.base = room.split("__b")[0]
        self.current = int(room.split("__b")[1]) if "__b" in room else None


def lk_identity(authorization: str = Header(default="")) -> LkIdentity:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Join the meeting first")
    try:
        claims = api.TokenVerifier(LK_KEY, LK_SECRET).verify(authorization[7:])
    except Exception:
        raise HTTPException(401, "Invalid meeting token")
    li = LkIdentity(claims.identity or "", (claims.video.room if claims.video else "") or "")
    li.name = claims.name or "Guest"
    return li


def poll_out(room: str, identity: str) -> dict | None:
    p = polls.get(room)
    if not p:
        return None
    counts = [0] * len(p["options"])
    for v in p["votes"].values():
        counts[v] += 1
    return {
        "id": p["id"], "question": p["question"], "options": p["options"],
        "open": p["open"], "counts": counts, "mine": p["votes"].get(identity),
    }


class PollReq(BaseModel):
    question: str
    options: list[str]


class VoteReq(BaseModel):
    option: int


@app.get("/api/poll")
def poll_get(me: LkIdentity = Depends(lk_identity)):
    return {"poll": poll_out(me.room, me.identity)}


@app.post("/api/poll")
def poll_create(req: PollReq, me: LkIdentity = Depends(lk_identity)):
    global poll_seq
    if me.role not in ("admin", "pastor"):
        raise HTTPException(403, "Pastor or admin only")
    opts = [o.strip()[:80] for o in req.options if o.strip()][:6]
    if not req.question.strip() or len(opts) < 2:
        raise HTTPException(400, "Need a question and at least 2 options")
    poll_seq += 1
    polls[me.room] = {
        "id": poll_seq, "question": req.question.strip()[:200],
        "options": opts, "votes": {}, "open": True,
    }
    return {"poll": poll_out(me.room, me.identity)}


@app.post("/api/poll/vote")
def poll_vote(req: VoteReq, me: LkIdentity = Depends(lk_identity)):
    p = polls.get(me.room)
    if not p or not p["open"]:
        raise HTTPException(404, "No open poll")
    if not 0 <= req.option < len(p["options"]):
        raise HTTPException(400, "Bad option")
    p["votes"][me.identity] = req.option
    return {"poll": poll_out(me.room, me.identity)}


@app.post("/api/poll/close")
def poll_close(me: LkIdentity = Depends(lk_identity)):
    if me.role not in ("admin", "pastor"):
        raise HTTPException(403, "Pastor or admin only")
    if me.room in polls:
        polls[me.room]["open"] = False
    return {"poll": poll_out(me.room, me.identity)}


# --- breakout (prayer) rooms: separate LiveKit rooms named <base>__b<n> ---
breakouts: dict[str, dict] = {}  # base room -> {"count": int, "assign": {identity: n}}


class OpenBreakoutReq(BaseModel):
    count: int
    assign: bool = False


class JoinBreakoutReq(BaseModel):
    n: int


@app.get("/api/breakout")
def breakout_get(me: LkIdentity = Depends(lk_identity)):
    b = breakouts.get(me.base)
    return {
        "open": b is not None,
        "count": b["count"] if b else 0,
        "mine": b["assign"].get(me.identity) if b else None,
        "current": me.current,
    }


@app.post("/api/breakout/open")
async def breakout_open(req: OpenBreakoutReq, me: LkIdentity = Depends(lk_identity)):
    if me.role not in ("admin", "pastor"):
        raise HTTPException(403, "Pastor or admin only")
    if not 2 <= req.count <= 10:
        raise HTTPException(400, "2 to 10 rooms")
    assign: dict[str, int] = {}
    if req.assign:
        lk = lk_client()
        try:
            res = await lk.room.list_participants(api.ListParticipantsRequest(room=me.base))
        finally:
            await lk.aclose()
        ids = [p.identity for p in res.participants if p.identity.split(":")[0] not in STAFF]
        for i, ident in enumerate(ids):
            assign[ident] = i % req.count + 1
    breakouts[me.base] = {"count": req.count, "assign": assign}
    return {"ok": True}


@app.post("/api/breakout/close")
def breakout_close(me: LkIdentity = Depends(lk_identity)):
    if me.role not in ("admin", "pastor"):
        raise HTTPException(403, "Pastor or admin only")
    breakouts.pop(me.base, None)
    return {"ok": True}


@app.post("/api/breakout/join")
def breakout_join(req: JoinBreakoutReq, me: LkIdentity = Depends(lk_identity)):
    b = breakouts.get(me.base)
    if req.n == 0:
        room = me.base  # back to main; already admitted earlier
    else:
        if not b or not 1 <= req.n <= b["count"]:
            raise HTTPException(404, "Prayer room not open")
        room = f"{me.base}__b{req.n}"
    return mint(room, me.identity, me.name, me.role)

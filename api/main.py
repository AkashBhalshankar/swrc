import datetime as dt
import hashlib
import hmac
import json
import secrets
import sqlite3
import time

import jwt as pyjwt
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from livekit import api
from app.config import (
    ALLOWED_ORIGINS,
    ENVIRONMENT,
    LIVEKIT_API_KEY as LK_KEY,
    LIVEKIT_API_SECRET as LK_SECRET,
    LIVEKIT_URL as LK_URL,
    MAIN_PASSCODE,
    MAIN_ROOM,
    ROLES,
    SESSION_SECRET,
    STAFF_ROLES as STAFF,
    UPI_ID,
)
from app.database import db, initialize_database
from app.schemas import (
    AdmitReq,
    AnnounceReq,
    ApprovalReq,
    HostReq,
    JoinBreakoutReq,
    LoginReq,
    MicsReq,
    NewMeetingReq,
    OpenBreakoutReq,
    PasswordChangeReq,
    PasswordResetReq,
    PollReq,
    PrayerReq,
    RecordReq,
    RoleReq,
    ScheduleReq,
    SettingsReq,
    SignupReq,
    SongReq,
    SpeakReq,
    TokenReq,
    UpiReq,
    VoteReq,
)

initialize_database()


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
    if not u["approved"]:
        raise HTTPException(403, "Account access is suspended")
    return u


def admin_user(u: sqlite3.Row = Depends(current_user)) -> sqlite3.Row:
    if u["must_change_password"]:
        raise HTTPException(403, "Change your temporary password first")
    if u["role"] != "admin":
        raise HTTPException(403, "Admin only")
    return u


def staff_user(u: sqlite3.Row = Depends(current_user)) -> sqlite3.Row:
    if u["must_change_password"]:
        raise HTTPException(403, "Change your temporary password first")
    if u["role"] not in ("admin", "lyrics"):
        raise HTTPException(403, "Lyrics team only")
    return u


def user_out(u: sqlite3.Row) -> dict:
    return {
        "id": u["id"],
        "name": u["name"],
        "phone": u["phone"],
        "role": u["role"],
        "approved": bool(u["approved"]),
        "must_change_password": bool(u["must_change_password"]),
    }


app = FastAPI(title="SRWC Meeting API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(ALLOWED_ORIGINS),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), payment=(), usb=()"
    if ENVIRONMENT == "production":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/health/ready")
def ready():
    try:
        with db() as c:
            c.execute("SELECT 1").fetchone()
    except sqlite3.Error:
        raise HTTPException(503, "Database unavailable")
    return {"ok": True, "database": "ready", "environment": ENVIRONMENT}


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
                """INSERT INTO users(
                    name,phone,pw_hash,role,approved,must_change_password
                ) VALUES(?,?,?,?,?,0)""",
                (
                    name,
                    phone,
                    hash_pw(req.password),
                    "admin" if first else "member",
                    1 if first else 0,
                ),
            )
        except sqlite3.IntegrityError:
            raise HTTPException(409, "Phone already registered")
        u = c.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
    if not u["approved"]:
        return {
            "pending": True,
            "message": "Account created. An administrator must approve it before you can log in.",
        }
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
    if not u["approved"]:
        raise HTTPException(403, "Your account is waiting for administrator approval")
    fails.pop(key, None)
    agent = request.headers.get("user-agent", "").lower()
    device = (
        "Android"
        if "android" in agent
        else "iPhone/iPad"
        if "iphone" in agent or "ipad" in agent
        else "Windows"
        if "windows" in agent
        else "Mac"
        if "macintosh" in agent
        else "Browser"
    )
    with db() as c:
        c.execute(
            "INSERT INTO login_events(user_id,name,role,device,logged_at) VALUES(?,?,?,?,?)",
            (u["id"], u["name"], u["role"], device, ist_now().strftime("%Y-%m-%d %H:%M")),
        )
    return {"session": make_session(u["id"]), "user": user_out(u)}


@app.get("/api/me")
def me(u: sqlite3.Row = Depends(current_user)):
    return user_out(u)


@app.get("/api/login-events")
def login_events(_: sqlite3.Row = Depends(admin_user)):
    with db() as c:
        rows = c.execute(
            "SELECT id,user_id,name,role,device,logged_at FROM login_events ORDER BY id DESC LIMIT 100"
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/password/change")
def change_password(req: PasswordChangeReq, u: sqlite3.Row = Depends(current_user)):
    if not check_pw(req.current_password, u["pw_hash"]):
        raise HTTPException(400, "Current password is incorrect")
    if len(req.new_password) < 8:
        raise HTTPException(400, "New password must be at least 8 characters")
    if req.current_password == req.new_password:
        raise HTTPException(400, "Choose a different password")
    with db() as c:
        c.execute(
            "UPDATE users SET pw_hash=?, must_change_password=0 WHERE id=?",
            (hash_pw(req.new_password), u["id"]),
        )
        updated = c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    return {"user": user_out(updated)}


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


room_state: dict[str, dict] = {}  # local cache backed by SQLite
pending: dict[str, dict] = {}  # request id -> waiting-room entry


def state_of(room: str) -> dict:
    if room in room_state:
        return room_state[room]
    with db() as c:
        row = c.execute("SELECT * FROM room_states WHERE room=?", (room,)).fetchone()
    state = {
        "locked": bool(row["locked"]) if row else False,
        "waiting": bool(row["waiting"]) if row else False,
        "recording": bool(row["recording"]) if row else False,
        "mics_locked": bool(row["mics_locked"]) if row else False,
        "spotlight": row["spotlight"] if row else "",
    }
    room_state[room] = state
    return state


def save_state(room: str, state: dict) -> None:
    with db() as c:
        c.execute(
            """INSERT INTO room_states(
                room,locked,waiting,recording,mics_locked,spotlight,updated_at
            ) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP)
            ON CONFLICT(room) DO UPDATE SET
                locked=excluded.locked, waiting=excluded.waiting,
                recording=excluded.recording, mics_locked=excluded.mics_locked,
                spotlight=excluded.spotlight, updated_at=CURRENT_TIMESTAMP""",
            (
                room, int(bool(state["locked"])), int(bool(state["waiting"])),
                int(bool(state["recording"])), int(bool(state["mics_locked"])),
                state.get("spotlight", ""),
            ),
        )


def clear_state(room: str) -> None:
    room_state.pop(room, None)
    with db() as c:
        c.execute("DELETE FROM room_states WHERE room=?", (room,))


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
    # Guests and members can use camera/microphone; presentation is staff-only.
    sources = ["camera", "microphone"]
    if role in STAFF:
        sources.extend(["screen_share", "screen_share_audio"])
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
        if u["must_change_password"]:
            raise HTTPException(403, "Change your temporary password before joining")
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
    if "spotlight" in req.model_fields_set:
        st["spotlight"] = req.spotlight or ""
    save_state(req.room, st)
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


@app.get("/api/schedule")
def meeting_schedule():
    with db() as c:
        rows = c.execute(
            "SELECT id,title,room,starts_at,duration_minutes FROM scheduled_meetings ORDER BY starts_at LIMIT 100"
        ).fetchall()
    return [dict(row) for row in rows]


@app.get("/api/schedule/admin")
def admin_meeting_schedule(_: sqlite3.Row = Depends(admin_user)):
    with db() as c:
        rows = c.execute(
            "SELECT id,title,room,passcode,starts_at,duration_minutes FROM scheduled_meetings ORDER BY starts_at LIMIT 100"
        ).fetchall()
    return [dict(row) for row in rows]


@app.post("/api/schedule")
def schedule_meeting(req: ScheduleReq, u: sqlite3.Row = Depends(admin_user)):
    title = req.title.strip()[:120]
    starts_at = req.starts_at.strip()[:32]
    if not title or "T" not in starts_at:
        raise HTTPException(400, "Title and start time are required")
    if req.duration_minutes < 15 or req.duration_minutes > 480:
        raise HTTPException(400, "Duration must be between 15 and 480 minutes")
    if req.repeat_weeks not in (1, 4, 8, 12):
        raise HTTPException(400, "Repeat must be once, 4, 8, or 12 weeks")
    try:
        first_start = dt.datetime.fromisoformat(starts_at)
    except ValueError:
        raise HTTPException(400, "Enter a valid start time")
    passcode = req.passcode.strip() or f"{secrets.randbelow(10000):04d}"
    created = []
    with db() as c:
        for week in range(req.repeat_weeks):
            room = "m-" + secrets.token_urlsafe(6)
            occurrence = (first_start + dt.timedelta(weeks=week)).isoformat(timespec="minutes")
            c.execute("INSERT INTO meetings(room,passcode) VALUES(?,?)", (room, passcode))
            cursor = c.execute(
                """INSERT INTO scheduled_meetings(
                    title,room,passcode,starts_at,duration_minutes,created_by
                ) VALUES(?,?,?,?,?,?)""",
                (title, room, passcode, occurrence, req.duration_minutes, u["id"]),
            )
            created.append({"id": cursor.lastrowid, "title": title, "room": room, "passcode": passcode, "starts_at": occurrence, "duration_minutes": req.duration_minutes})
    return {**created[0], "meetings": created}


@app.post("/api/schedule/{schedule_id}/delete")
def delete_scheduled_meeting(schedule_id: int, _: sqlite3.Row = Depends(admin_user)):
    with db() as c:
        row = c.execute("SELECT room FROM scheduled_meetings WHERE id=?", (schedule_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Scheduled meeting not found")
        c.execute("DELETE FROM scheduled_meetings WHERE id=?", (schedule_id,))
        c.execute("DELETE FROM meetings WHERE room=?", (row["room"],))
    return {"ok": True}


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


@app.post("/api/users/{uid}/approval")
def set_approval(uid: int, req: ApprovalReq, a: sqlite3.Row = Depends(admin_user)):
    if uid == a["id"] and not req.approved:
        raise HTTPException(400, "Cannot suspend your own account")
    with db() as c:
        cur = c.execute(
            "UPDATE users SET approved=? WHERE id=?", (int(req.approved), uid)
        )
    if cur.rowcount == 0:
        raise HTTPException(404, "User not found")
    return {"ok": True}


@app.post("/api/users/{uid}/password")
def reset_password(uid: int, req: PasswordResetReq, a: sqlite3.Row = Depends(admin_user)):
    if uid == a["id"]:
        raise HTTPException(400, "Use Account settings to change your own password")
    if len(req.new_password) < 8:
        raise HTTPException(400, "Temporary password must be at least 8 characters")
    with db() as c:
        cur = c.execute(
            "UPDATE users SET pw_hash=?, must_change_password=1 WHERE id=?",
            (hash_pw(req.new_password), uid),
        )
    if cur.rowcount == 0:
        raise HTTPException(404, "User not found")
    return {"ok": True}


def lk_client() -> api.LiveKitAPI:
    return api.LiveKitAPI(LK_URL.replace("ws", "http", 1), LK_KEY, LK_SECRET)


@app.post("/api/host/mute-all")
async def mute_all(req: HostReq, admin: sqlite3.Row = Depends(admin_user)):
    st = state_of(req.room)
    st["mics_locked"] = True
    save_state(req.room, st)
    granted.pop(req.room, None)
    lk = lk_client()
    muted = 0
    try:
        res = await lk.room.list_participants(api.ListParticipantsRequest(room=req.room))
        for p in res.participants:
            # Keep the host speaking, but mute every other attendee—including staff.
            if p.identity == f"admin:u{admin['id']}":
                continue
            await lk.room.update_participant(
                api.UpdateParticipantRequest(
                    room=req.room,
                    identity=p.identity,
                    permission=perm(False, p.identity.split(":")[0]),
                )
            )
            muted += await mute_audio(lk, req.room, p)
        await lk.room.update_room_metadata(
            api.UpdateRoomMetadataRequest(room=req.room, metadata=json.dumps(st))
        )
    finally:
        await lk.aclose()
    return {"ok": True, "muted": muted, "mics_locked": True}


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


@app.post("/api/host/end")
async def end_meeting(req: HostReq, _: sqlite3.Row = Depends(admin_user)):
    lk = lk_client()
    try:
        await lk.room.delete_room(api.DeleteRoomRequest(room=req.room))
    finally:
        await lk.aclose()
    clear_state(req.room)
    granted.pop(req.room, None)
    return {"ok": True}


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
        save_state(req.room, st)
        try:
            await lk.room.update_room_metadata(
                api.UpdateRoomMetadataRequest(room=req.room, metadata=json.dumps(st))
            )
        except Exception:
            pass
    finally:
        await lk.aclose()
    return st


def perm(mic: bool, role: str = "member") -> api.ParticipantPermission:
    src = [api.TrackSource.CAMERA]
    if role in STAFF:
        src.extend([api.TrackSource.SCREEN_SHARE, api.TrackSource.SCREEN_SHARE_AUDIO])
    if mic:
        src.append(api.TrackSource.MICROPHONE)
    return api.ParticipantPermission(
        can_subscribe=True, can_publish=True, can_publish_data=True, can_publish_sources=src
    )


async def mute_audio(lk, room: str, p) -> int:
    muted = 0
    for t in p.tracks:
        if t.type == api.TrackType.AUDIO and not t.muted:
            await lk.room.mute_published_track(
                api.MuteRoomTrackRequest(room=room, identity=p.identity, track_sid=t.sid, muted=True)
            )
            muted += 1
    return muted


@app.post("/api/host/mics")
async def host_mics(req: MicsReq, admin: sqlite3.Row = Depends(admin_user)):
    st = state_of(req.room)
    st["mics_locked"] = req.locked
    save_state(req.room, st)
    granted.pop(req.room, None)
    lk = lk_client()
    try:
        try:
            res = await lk.room.list_participants(api.ListParticipantsRequest(room=req.room))
            for p in res.participants:
                if p.identity == f"admin:u{admin['id']}":
                    continue
                await lk.room.update_participant(
                    api.UpdateParticipantRequest(
                        room=req.room,
                        identity=p.identity,
                        permission=perm(not req.locked, p.identity.split(":")[0]),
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
                    permission=perm(True, req.identity.split(":")[0]),
                    attributes={"hand": "0"},
                )
            )
        else:
            g.discard(req.identity)
            await lk.room.update_participant(
                api.UpdateParticipantRequest(
                    room=req.room,
                    identity=req.identity,
                    permission=perm(False, req.identity.split(":")[0]),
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
    if u["must_change_password"]:
        raise HTTPException(403, "Change your temporary password first")
    if u["role"] not in ("admin", "pastor"):
        raise HTTPException(403, "Pastor or admin only")
    return u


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


@app.get("/api/upi")
def get_upi():
    with db() as c:
        r = c.execute("SELECT value FROM kv WHERE key='upi_id'").fetchone()
    return {"upi_id": r["value"] if r else UPI_ID}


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

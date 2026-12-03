from pydantic import BaseModel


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
    name: str = ""


class NewMeetingReq(BaseModel):
    passcode: str = ""


class ScheduleReq(BaseModel):
    title: str
    starts_at: str
    duration_minutes: int = 60
    passcode: str = ""
    repeat_weeks: int = 1


class RoleReq(BaseModel):
    role: str


class ApprovalReq(BaseModel):
    approved: bool


class PasswordChangeReq(BaseModel):
    current_password: str
    new_password: str


class PasswordResetReq(BaseModel):
    new_password: str


class HostReq(BaseModel):
    room: str
    identity: str | None = None


class SettingsReq(BaseModel):
    room: str
    locked: bool | None = None
    waiting: bool | None = None
    spotlight: str | None = None


class AdmitReq(BaseModel):
    rid: str
    allow: bool


class SongReq(BaseModel):
    title: str
    lang: str = "te"
    body: str


class AnnounceReq(BaseModel):
    text: str = ""


class RecordReq(BaseModel):
    room: str
    on: bool


class MicsReq(BaseModel):
    room: str
    locked: bool


class SpeakReq(BaseModel):
    room: str
    identity: str
    allow: bool


class PrayerReq(BaseModel):
    name: str = ""
    text: str


class UpiReq(BaseModel):
    upi_id: str


class PollReq(BaseModel):
    question: str
    options: list[str]


class VoteReq(BaseModel):
    option: int


class OpenBreakoutReq(BaseModel):
    count: int
    assign: bool = False


class JoinBreakoutReq(BaseModel):
    n: int

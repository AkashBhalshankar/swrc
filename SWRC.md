# SRWC Church Meeting App: Project Plan

A self-hosted, Zoom-like meeting web app for the SRWC (Shalom Revival Worship Center) church community, S.R. Nagar, Hyderabad.

---

## 1. Idea

Replace the paid Zoom subscription with our own meeting app built on open-source LiveKit, self-hosted on Oracle Cloud's free tier. It should feel warm, spiritual, and professional, and be simple enough for non-technical members (including elders) to join from a phone.

### Goals
- Cut the monthly Zoom cost to near zero.
- Support 100 to 200 people on video at once.
- Keep every Zoom feature the church actually uses, plus church-specific ones (lyrics display, worship audio mode, role-based control).
- Smooth, lag-free experience and a user-friendly UI.

### Meeting pattern
| Service | Time |
|---|---|
| Daily evening meeting | Every day, 7 PM to 9 PM |
| Sunday worship | 10 AM and 6 PM (largest crowd; live from about 9:30 AM to 1:30 PM) |
| Friday fasting prayer | 7 PM weekly (falls inside the daily 7 PM slot) |
| All-night service | Occasional, 10 PM to 4 AM |
| Christmas season | Long sessions, about 10 AM to 5 PM |

- Most meetings are weekly or occasional, not daily.
- Participants are encouraged to keep their video on.
- Meetings run in Telugu and English.

---

## 2. Cost reasoning

| Option | Approx. cost |
|---|---|
| Zoom Business (300 participants, India, 10-user minimum) | about Rs 18,000 to 20,000 per month plus GST |
| Zoom Pro (100 participants cap) | about Rs 1,100 to 1,400 per user per month |
| Self-hosted LiveKit on Oracle Always Free | Rs 0 within free limits |
| Oracle pay-as-you-go overage | about $0.0085 per GB beyond the free 10 TB (about Rs 750 per extra TB) |

Notes (verify current prices before committing):
- Oracle pay-as-you-go is usage-based, not a fixed fee. The free resources stay free; only usage beyond the free limits is billed.
- Rough bandwidth: 200 viewers with a paginated, low-quality grid at about 1 to 1.5 Mbps each is about 90 to 135 GB per hour.
  - 4-hour Sunday: about 0.5 TB. A month of Sundays: about 2 to 3 TB.
  - 7-hour Christmas day: about 1 TB.
  - All of this fits inside the free 10 TB per month.
  - Daily 3-hour meetings with 200 people would pass 10 TB (about 12 TB per month, about Rs 1,500 extra).
  - Daily 7 PM to 9 PM meeting: 60 hours a month, about 5 to 8 TB at a full 200 people with video on. Adding the Sunday morning sessions (about 1.5 to 2 TB) brings the worst case to roughly 7 to 10 TB, right at the free limit. Normal daily attendance is likely lower, so this should stay free, but track monthly usage and keep the paginated grid and adaptive quality on.

---

## 3. Personas (roles)

| Persona | What they can do | Screens they use |
|---|---|---|
| Admin | Everything: creates meetings, assigns roles, controls recording and lock | All screens, host panel |
| Pastor | Speaks and teaches only; gets spotlight | Meeting |
| Singer / worship team | Sings; uses high-quality music mode | Meeting |
| Lyrics team | Pastes and controls lyrics and verse slides only (a separate team from the singers) | Meeting, lyrics control |
| Member | Watches, chats, raises hand, reacts | Home, pre-join, meeting, lyrics view |

Roles are enforced through LiveKit token permissions (publish audio or video, data messages, admin rights).

---

## 4. Features

### Core (launch)
1. **Join**
   - One permanent link and passcode for regular services.
   - Host-only "New meeting" button that creates a random one-time link and passcode for special or private meetings.
2. **Meeting**
   - Video and audio for 100 to 200 people.
   - Paginated grid (9 to 16 tiles per page), adaptive stream, and simulcast.
   - Pastor spotlight and active-speaker highlight.
   - Music mode for worship (noise suppression off for clean singing).
3. **Roles and permissions** as in section 3.
4. **Lyrics and verses**
   - Song library maintained by the lyrics team (Telugu and English).
   - Lyrics team pushes each slide to every screen through LiveKit's data channel.
5. **Interaction**
   - Chat, raise hand, reactions (amen, clap, praying hands), and screen share.
   - Host can grant a raised hand permission to speak.
6. **Host tools**
   - Mute all, mute on entry, remove participant, lock meeting, waiting room.
   - Attendance tracking.
   - Automatic recording for replay.

### Launch add-ons
- Installable web app (PWA) that works on Android and iPhone from the link.
- Mic and camera check before joining.
- Auto-reconnect and a weak-network (audio-only or low-data) mode.
- One-tap "share to WhatsApp" for the meeting link.
- Home page with next-service countdown and weekly schedule.
- Pinned announcements banner.
- Large text and a light or dark toggle for readability.

### Phase 2 and later
- Live Telugu and English captions (speech-to-text plus translation).
- YouTube Live and Facebook Live streaming (RTMP via LiveKit Egress).
- Breakout prayer rooms.
- Prayer-request box.
- UPI offering QR.
- Polls.
- APK wrapper (Capacitor or TWA) if needed.

---

## 5. Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js (React), Tailwind CSS, shadcn/ui, LiveKit React components |
| App type | PWA (installable web app) |
| Backend | FastAPI (Python): join tokens, passcodes, roles, songs, attendance. Node API routes are an alternative. |
| Database | SQLite to start, Postgres later |
| Real-time video | Self-hosted LiveKit server (SFU) |
| Recording and streaming | LiveKit Egress |
| Hosting | Oracle Cloud Always Free ARM VM (Hyderabad or Mumbai region) |
| Deployment | Docker Compose with Caddy for HTTPS |
| Captions (phase 2) | Speech-to-text (for example Whisper) plus translation |

Notes:
- The backend only issues tokens and handles light work. LiveKit carries all the video, so backend language does not affect smoothness.
- Smoothness comes from region choice, adaptive stream and simulcast, and paginated grids.
- LLMs are not needed at launch; they are only for phase 2 captions.
- Open ports needed on the VM: HTTPS, LiveKit signaling, UDP media range, and TURN.

---

## 6. UI and theme

### Direction
Professional and warm spiritual: green, white, and black.

### Palette
| Use | Color |
|---|---|
| Primary forest green | `#1F4D3A` |
| Light green accent | `#3E8B67`, `#7FC4A0` |
| Ivory white (join and home pages) | `#FAF7F0` |
| Charcoal black (meeting screen) | `#161A18` |
| Soft highlight (hand raise, active speaker) | `#F2E3B3` |
| Leave or remove | red (`#A32D2D` / `#F09595`) |

### Typography
- Headings: Oswald (or similar bold condensed).
- Telugu: Noto Sans Telugu.
- Body: Inter.

### Style notes
- Mobile-first, Google Meet-style layout: large speaker tile, small participant strip, bottom control bar.
- Church logo on the join page.
- Larger pastor tile with a soft highlight for the active speaker.
- Bigger text and a light or dark toggle for older members.
- Bilingual labels (Telugu and English).

---

## 7. Screens

1. **Home:** next-service card with countdown, weekly schedule, Join button.
2. **Pre-join check:** camera preview, mic and camera toggles, mic level, passcode, Join.
3. **Meeting:** video grid, pastor spotlight, bottom bar (mic, camera, raise hand, chat, leave), live count.
4. **Lyrics view:** lyrics or verse slide shown large, with small speaker tiles above.
5. **Lyrics control (lyrics team):** song library, current slide, next and previous.
6. **Host panel:** mute all, record, lock, participant list with roles, raised hands, and remove.
7. **New meeting (admin):** generates a random link and passcode.

---

## 8. Phases

### Phase 0: Local prototype
- Run `livekit-server --dev` (or Docker) and the app on a laptop.
- Test with several browser tabs and a phone on the same Wi-Fi.
- Prove: join, video and audio, chat, roles.

### Phase 1: MVP
- Permanent room with link and passcode, plus host-only random meetings.
- Meeting screen with paginated grid, spotlight, music mode.
- Roles and permissions (admin, pastor, singer, lyrics team, member).
- Chat, raise hand, reactions, screen share.
- Host tools: mute all, remove, lock.
- Green, white, and black theme in Telugu and English.

### Phase 2: Go live on the Oracle VM
- Deploy with Docker and Caddy (HTTPS) in the Hyderabad or Mumbai region.
- Open required ports and set up TURN.
- Add lyrics and verse display with the lyrics control screen.
- Automatic recording, attendance, waiting room.
- PWA install, mic and camera check, WhatsApp share, home page countdown.
- Load test in steps: 20, then 50, then 100 to 200 people.
- Run a trial service before the first real Sunday.

### Phase 3: Enhancements
- Telugu and English live captions.
- YouTube Live and Facebook Live streaming.
- Breakout prayer rooms, prayer-request box, UPI offering QR, polls.
- Optional APK wrapper.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Bandwidth beyond the free 10 TB | Paginated grid, adaptive quality; Oracle pay-as-you-go overage is small |
| 200 videos on one VM | Load test early; keep grid pages small; scale VM if needed |
| Members on weak networks | Auto-reconnect, audio-only mode |
| Passcode leaks | Change passcode anytime; waiting room; lock meeting |
| Long sessions (all-night, Christmas) | Test 4+ hour sessions; keep reconnect logic solid |
| Firewall or UDP blocked on some networks | TURN over TLS as fallback |

---

## 10. Open questions
- Will members join with just the link and passcode, or also with login?
- Is Telugu the main app language, or bilingual by default?
- Who are the lyrics team members and who are the admins at launch?
- Domain name for the permanent link (for example a church subdomain)?
- Church logo file for the join page?

"use client";

import { useEffect, useMemo, useState } from "react";
import { AudioPresets, ConnectionState, Track } from "livekit-client";
import { useT } from "@/lib/i18n";
import {
  ControlBar,
  FocusLayout,
  GridLayout,
  ParticipantTile,
  RoomAudioRenderer,
  useChat,
  useDataChannel,
  useLocalParticipant,
  useConnectionState,
  useParticipants,
  useRoomContext,
  useRoomInfo,
  useTracks,
  CarouselLayout,
  Chat,
} from "@livekit/components-react";

import { API } from "@/lib/api";
import { LyricsControl, LyricsView } from "@/components/Lyrics";
import { OfferingCard } from "@/components/Offering";
import { BiblePanel } from "@/components/Bible";
import { PollPanel, usePoll } from "@/components/Poll";
import { BreakoutAdmin, BreakoutBar, useBreakout } from "@/components/Breakout";
import type { Conn } from "@/components/RoomShell";
import { useAnnouncement, whatsappLink } from "@/components/ServiceCard";
const EMOJI = ["🙏", "👏", "🙌", "❤️"];
// Role comes from the identity prefix set by the server; attributes are client-editable.
const roleOf = (p: { identity: string }) => p.identity.split(":")[0] || "member";

type Props = {
  room: string;
  role: string;
  session: string;
  token: string;
  onSwitch: (c: Conn) => void;
};

export default function Meeting({ room, role, session, token, onSwitch }: Props) {
  const t = useT();
  const room_ = useRoomContext();
  const conn = useConnectionState();
  const [lowData, setLowData] = useState(false);
  const [music, setMusic] = useState(false);
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const [panel, setPanel] = useState<"chat" | "people" | "lyrics" | "offering" | "poll" | "rooms" | "bible" | null>(null);
  const [floating, setFloating] = useState<{ id: number; e: string }[]>([]);
  const [page, setPage] = useState(0);
  const isAdmin = role === "admin";
  const { metadata } = useRoomInfo();
  const rs = useMemo(() => {
    try {
      return JSON.parse(metadata || "{}") as { locked?: boolean; waiting?: boolean; recording?: boolean; mics_locked?: boolean };
    } catch {
      return {};
    }
  }, [metadata]);
  const announcement = useAnnouncement();
  const { poll, refresh: refreshPoll } = usePoll(token);
  const bo = useBreakout(token, onSwitch);

  // Low-data mode: stop receiving and sending video, keep audio.
  useEffect(() => {
    room_.remoteParticipants.forEach((p) =>
      p.videoTrackPublications.forEach((pub) => pub.setSubscribed(!lowData)),
    );
    if (lowData) localParticipant.setCameraEnabled(false);
  }, [lowData, participants, tracks, room_, localParticipant]);
  const [queue, setQueue] = useState<{ rid: string; name: string }[]>([]);
  const handUp = localParticipant.attributes?.hand === "1";

  const { send: sendReaction } = useDataChannel("reaction", (msg) => {
    const e = new TextDecoder().decode(msg.payload);
    pop(e);
  });
  const { chatMessages } = useChat();

  function pop(e: string) {
    const id = Math.random();
    setFloating((f) => [...f, { id, e }]);
    setTimeout(() => setFloating((f) => f.filter((x) => x.id !== id)), 3000);
  }
  function react(e: string) {
    pop(e);
    sendReaction(new TextEncoder().encode(e), { reliable: false });
  }
  function toggleHand() {
    localParticipant.setAttributes({ hand: handUp ? "0" : "1" });
  }

  // Spotlight: screen share first, else pastor, else none.
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare);
  const pastor = tracks.find(
    (t) => t.source === Track.Source.Camera && roleOf(t.participant) === "pastor",
  );
  const lyricist = participants.find(
    (p) => ["lyrics", "admin", "pastor"].includes(roleOf(p)) && p.attributes?.slide,
  );
  const focus = screen ?? pastor;
  const rest = tracks.filter((t) => t !== focus);

  const PAGE = 12;
  const pages = Math.max(1, Math.ceil(tracks.length / PAGE));
  useEffect(() => {
    if (page >= pages) setPage(pages - 1);
  }, [pages, page]);
  const pageTracks = useMemo(
    () => tracks.slice(page * PAGE, page * PAGE + PAGE),
    [tracks, page],
  );

  async function host(path: string, identity?: string) {
    await fetch(`${API}/api/host/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session}`,
      },
      body: JSON.stringify({ room, identity }),
    });
  }

  useEffect(() => {
    if (!isAdmin) return;
    const load = () =>
      fetch(`${API}/api/host/waiting?room=${encodeURIComponent(room)}`, {
        headers: { Authorization: `Bearer ${session}` },
      })
        .then((r) => (r.ok ? r.json() : []))
        .then(setQueue)
        .catch(() => {});
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [isAdmin, room, session]);

  async function setting(body: { locked?: boolean; waiting?: boolean }) {
    await fetch(`${API}/api/host/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
      body: JSON.stringify({ room, ...body }),
    });
  }

  // Music mode: no noise suppression/echo cancel/AGC and high-bitrate stereo, for singing.
  async function toggleMusic() {
    const next = !music;
    setMusic(next);
    await localParticipant.setMicrophoneEnabled(false);
    await localParticipant.setMicrophoneEnabled(
      true,
      next
        ? { noiseSuppression: false, echoCancellation: false, autoGainControl: false, channelCount: 2 }
        : { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
      next ? { audioPreset: AudioPresets.musicHighQualityStereo, dtx: false, red: false } : undefined,
    );
  }

  async function post(path: string, body: unknown) {
    await fetch(`${API}/api/host/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
      body: JSON.stringify(body),
    });
  }

  async function record(on: boolean) {
    const r = await fetch(`${API}/api/host/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
      body: JSON.stringify({ room, on }),
    });
    if (!r.ok) alert((await r.json().catch(() => ({}))).detail ?? "Recording failed");
  }

  async function admit(rid: string, allow: boolean) {
    await fetch(`${API}/api/host/admit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
      body: JSON.stringify({ rid, allow }),
    });
    setQueue((q) => q.filter((x) => x.rid !== rid));
  }

  const hands = participants.filter((p) => p.attributes?.hand === "1");
  const btn =
    "rounded-lg px-3 py-2 text-sm font-medium text-white bg-[#1F4D3A] hover:bg-[#3E8B67]";

  return (
    <div className="relative flex h-full flex-col bg-[#161A18] text-white">
      <div className="flex items-center justify-between px-4 py-2 text-sm">
        <span className="font-semibold text-[#7FC4A0]">SRWC Meeting</span>
        <span>
          {rs.recording && <span className="mr-3 text-[#F09595]">● REC</span>}
          {rs.mics_locked && !isAdmin && (
            <span className="mr-3 text-[#F2E3B3]">Mics: host-controlled</span>
          )}
          {rs.locked && <span className="mr-3 text-[#F09595]">🔒 Locked</span>}
          {rs.waiting && <span className="mr-3 text-[#F2E3B3]">Waiting room on</span>}
          {participants.length} {t("online")}
          {hands.length > 0 && (
            <span className="ml-3 rounded bg-[#F2E3B3] px-2 py-0.5 text-[#161A18]">
              ✋ {hands.length}
            </span>
          )}
        </span>
      </div>

      {conn === ConnectionState.Reconnecting && (
        <div className="bg-[#A32D2D] px-4 py-1 text-center text-sm">{t("Reconnecting…")}</div>
      )}
      <BreakoutBar st={bo.st} go={bo.go} />
      {announcement && (
        <div className="bg-[#F2E3B3] px-4 py-1 text-center text-sm text-[#161A18]">
          📌 {announcement}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {lyricist ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
              <div className="min-h-0 flex-1">
                <LyricsView
                  title={lyricist.attributes?.slideTitle ?? ""}
                  text={lyricist.attributes?.slide ?? ""}
                />
              </div>
              <div className="h-28">
                <CarouselLayout tracks={tracks}>
                  <ParticipantTile />
                </CarouselLayout>
              </div>
            </div>
          ) : focus ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
              <div className="min-h-0 flex-1 rounded-xl ring-2 ring-[#F2E3B3]">
                <FocusLayout trackRef={focus} />
              </div>
              <div className="h-28">
                <CarouselLayout tracks={rest}>
                  <ParticipantTile />
                </CarouselLayout>
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 p-2">
              <GridLayout tracks={pageTracks}>
                <ParticipantTile />
              </GridLayout>
              {pages > 1 && (
                <div className="flex justify-center gap-3 pt-1 text-sm">
                  <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                    ‹
                  </button>
                  {page + 1}/{pages}
                  <button
                    disabled={page === pages - 1}
                    onClick={() => setPage(page + 1)}
                  >
                    ›
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {panel && (
          <aside className="w-80 shrink-0 overflow-y-auto border-l border-white/10 bg-[#1b201e] p-3">
            {panel === "chat" ? (
              <Chat style={{ height: "100%" }} />
            ) : panel === "bible" ? (
              <BiblePanel canShow={isAdmin || role === "pastor" || role === "lyrics"} />
            ) : panel === "rooms" ? (
              <BreakoutAdmin token={token} st={bo.st} refresh={bo.refresh} />
            ) : panel === "poll" ? (
              <PollPanel
                token={token}
                canCreate={isAdmin || role === "pastor"}
                poll={poll}
                refresh={refreshPoll}
              />
            ) : panel === "offering" ? (
              <OfferingCard bare />
            ) : panel === "lyrics" ? (
              <LyricsControl session={session} />
            ) : (
              <ul className="space-y-2 text-sm">
                {isAdmin && queue.length > 0 && (
                  <li className="space-y-1 rounded bg-[#F2E3B3] p-2 text-[#161A18]">
                    <p className="font-semibold">Waiting to join</p>
                    {queue.map((q) => (
                      <div key={q.rid} className="flex items-center gap-2">
                        <span className="flex-1 truncate">{q.name}</span>
                        <button
                          className="rounded bg-[#1F4D3A] px-2 py-0.5 text-xs text-white"
                          onClick={() => admit(q.rid, true)}
                        >
                          Admit
                        </button>
                        <button
                          className="rounded bg-[#A32D2D] px-2 py-0.5 text-xs text-white"
                          onClick={() => admit(q.rid, false)}
                        >
                          Deny
                        </button>
                      </div>
                    ))}
                  </li>
                )}
                {participants.map((p) => (
                  <li key={p.identity} className="flex items-center gap-2">
                    <span className="flex-1 truncate">
                      {p.attributes?.hand === "1" && "✋ "}
                      {p.name || p.identity}
                      <span className="ml-1 text-xs text-[#7FC4A0]">
                        {roleOf(p)}
                      </span>
                    </span>
                    {isAdmin && !p.isLocal && rs.mics_locked && !["admin", "pastor", "singer", "lyrics"].includes(roleOf(p)) && (
                      <>
                        <button
                          className="rounded bg-[#1F4D3A] px-2 py-0.5 text-xs"
                          onClick={() => post("speak", { room, identity: p.identity, allow: true })}
                        >
                          Allow mic
                        </button>
                        <button
                          className="rounded border border-white/30 px-2 py-0.5 text-xs"
                          onClick={() => post("speak", { room, identity: p.identity, allow: false })}
                        >
                          Revoke
                        </button>
                      </>
                    )}
                    {isAdmin && !p.isLocal && (
                      <button
                        className="rounded bg-[#A32D2D] px-2 py-0.5 text-xs"
                        onClick={() => host("remove", p.identity)}
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-24 right-6 flex flex-col-reverse gap-1 text-4xl">
        {floating.map((f) => (
          <span key={f.id} className="animate-bounce">
            {f.e}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 p-2">
        <ControlBar
          variation="minimal"
          controls={{ chat: false, leave: true, screenShare: role !== "member" }}
        />
        <button className={btn} onClick={toggleHand}>
          {handUp ? t("Lower ✋") : t("Raise ✋")}
        </button>
        {EMOJI.map((e) => (
          <button key={e} className="text-2xl" onClick={() => react(e)}>
            {e}
          </button>
        ))}
        <button className={btn} onClick={() => setPanel(panel === "chat" ? null : "chat")}>
          {t("Chat")}{chatMessages.length ? ` (${chatMessages.length})` : ""}
        </button>
        <button className={btn} onClick={() => setPanel(panel === "people" ? null : "people")}>
          {t("People")}
        </button>
        <button className={btn} onClick={() => setLowData(!lowData)}>
          {lowData ? t("Low data on") : t("Low data")}
        </button>
        {(isAdmin || role === "pastor") && (
          <button className={btn} onClick={() => setPanel(panel === "rooms" ? null : "rooms")}>
            Prayer rooms
          </button>
        )}
        <button className={btn} onClick={() => setPanel(panel === "bible" ? null : "bible")}>
          📖 Bible
        </button>
        <button className={btn} onClick={() => setPanel(panel === "poll" ? null : "poll")}>
          📊 Poll{poll?.open && poll.mine === null && panel !== "poll" ? " •" : ""}
        </button>
        <button className={btn} onClick={() => setPanel(panel === "offering" ? null : "offering")}>
          🙏 Offering
        </button>
        <a
          className={btn}
          target="_blank"
          rel="noreferrer"
          href={whatsappLink(`Join SRWC: ${location.origin}/join/${room}`)}
        >
          {t("Invite")}
        </a>
        {(isAdmin || role === "singer") && (
          <button className={btn} onClick={toggleMusic} title="Use headphones to avoid echo">
            {music ? "🎵 Music mode: on" : "🎵 Music mode"}
          </button>
        )}
        {(isAdmin || role === "lyrics") && (
          <button className={btn} onClick={() => setPanel(panel === "lyrics" ? null : "lyrics")}>
            Lyrics
          </button>
        )}
        {isAdmin && (
          <>
            <button className={btn} onClick={() => host("mute-all")}>
              Mute all
            </button>
            <button className={btn} onClick={() => setting({ locked: !rs.locked })}>
              {rs.locked ? "Unlock" : "Lock"}
            </button>
            <button className={btn} onClick={() => setting({ waiting: !rs.waiting })}>
              {rs.waiting ? "Waiting room: off" : "Waiting room: on"}
            </button>
            <button
              className={btn}
              onClick={() => post("mics", { room, locked: !rs.mics_locked })}
            >
              {rs.mics_locked ? "Mics: host-only" : "Mics: open"}
            </button>
            <button className={btn} onClick={() => record(!rs.recording)}>
              {rs.recording ? "Stop recording" : "Record"}
            </button>
            {queue.length > 0 && (
              <button className={btn} onClick={() => setPanel("people")}>
                {queue.length} waiting
              </button>
            )}
          </>
        )}
      </div>
      <RoomAudioRenderer />
    </div>
  );
}

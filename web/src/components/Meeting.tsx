"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AudioPresets, ConnectionQuality, ConnectionState, LocalVideoTrack, Track } from "livekit-client";
import { BackgroundProcessor, supportsBackgroundProcessors } from "@livekit/track-processors";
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
  MediaDeviceMenu,
  useConnectionQualityIndicator,
  useSpeakingParticipants,
} from "@livekit/components-react";

import { API } from "@/lib/api";
import { LyricsControl, LyricsView } from "@/components/Lyrics";
import { OfferingCard } from "@/components/Offering";
import { BiblePanel } from "@/components/Bible";
import { PollPanel, usePoll } from "@/components/Poll";
import { BreakoutAdmin, BreakoutBar, useBreakout } from "@/components/Breakout";
import type { Conn } from "@/components/RoomShell";
import { useAnnouncement, whatsappLink } from "@/components/ServiceCard";
import Whiteboard from "@/components/Whiteboard";
type Reaction = { icon: string; label: string };

const REACTIONS: Reaction[] = [
  { icon: "🙏", label: "Amen!" },
  { icon: "🙌", label: "Hallelujah!" },
  { icon: "👏", label: "Praise the Lord!" },
  { icon: "✨", label: "Glory to God!" },
  { icon: "❤️", label: "God is good!" },
];
// Role comes from the identity prefix set by the server; attributes are client-editable.
const roleOf = (p: { identity: string }) => p.identity.split(":")[0] || "member";

type Props = {
  room: string;
  role: string;
  session: string;
  token: string;
  onSwitch: (c: Conn) => void;
};

type MeetingLayout = "auto" | "grid" | "speaker" | "sidebar";
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechRecognitionLike = { continuous: boolean; interimResults: boolean; lang: string; onresult: ((event: SpeechEvent) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export default function Meeting({ room, role, session, token, onSwitch }: Props) {
  const t = useT();
  const room_ = useRoomContext();
  const conn = useConnectionState();
  const [lowData, setLowData] = useState(false);
  const [music, setMusic] = useState(false);
  const [layout, setLayout] = useState<MeetingLayout>("auto");
  const [pinnedIdentity, setPinnedIdentity] = useState("");
  const participants = useParticipants();
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const activeSpeakers = useSpeakingParticipants();
  const { quality: connectionQuality } = useConnectionQualityIndicator({ participant: localParticipant });
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const [panel, setPanel] = useState<"chat" | "people" | "lyrics" | "offering" | "poll" | "rooms" | "bible" | "whiteboard" | "host" | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [floating, setFloating] = useState<(Reaction & { id: number })[]>([]);
  const [page, setPage] = useState(0);
  const [captioning, setCaptioning] = useState(false);
  const [caption, setCaption] = useState<{ name: string; text: string } | null>(null);
  const [captionLanguage, setCaptionLanguage] = useState("en-IN");
  const [transcript, setTranscript] = useState<{ at: Date; name: string; text: string }[]>([]);
  const [backgroundBlur, setBackgroundBlur] = useState(false);
  const [localRecording, setLocalRecording] = useState(false);
  const [hostNotice, setHostNotice] = useState("");
  const [mutingAll, setMutingAll] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionActiveRef = useRef(false);
  const captionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backgroundProcessorRef = useRef<ReturnType<typeof BackgroundProcessor> | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const isAdmin = role === "admin";
  const { metadata } = useRoomInfo();
  const rs = useMemo(() => {
    try {
      return JSON.parse(metadata || "{}") as { locked?: boolean; waiting?: boolean; recording?: boolean; mics_locked?: boolean; spotlight?: string };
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
  useEffect(() => () => {
    recognitionActiveRef.current = false;
    recognitionRef.current?.stop();
    if (captionTimerRef.current) clearTimeout(captionTimerRef.current);
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);
  const [queue, setQueue] = useState<{ rid: string; name: string }[]>([]);
  const handUp = localParticipant.attributes?.hand === "1";

  const { send: sendReaction } = useDataChannel("reaction", (msg) => {
    const value = new TextDecoder().decode(msg.payload);
    try {
      const reaction = JSON.parse(value) as Reaction;
      if (reaction.icon && reaction.label) pop(reaction);
    } catch {
      // Keep reactions sent by older clients visible during rollout.
      pop({ icon: value, label: "Praise!" });
    }
  });
  const { send: sendCaption } = useDataChannel("captions", (message) => {
    try {
      const data = JSON.parse(new TextDecoder().decode(message.payload)) as { text: string; name: string; final?: boolean };
      showCaption(data.name || "Speaker", data.text, data.final);
    } catch {
      // Ignore malformed caption messages.
    }
  });
  const { chatMessages } = useChat();

  function pop(reaction: Reaction) {
    const id = Math.random();
    setFloating((items) => [...items.slice(-3), { id, ...reaction }]);
    setTimeout(() => setFloating((f) => f.filter((x) => x.id !== id)), 3000);
  }
  function react(reaction: Reaction) {
    pop(reaction);
    sendReaction(new TextEncoder().encode(JSON.stringify(reaction)), { reliable: true });
  }
  function showCaption(name: string, text: string, final = false) {
    if (!text.trim()) return;
    setCaption({ name, text: text.trim() });
    if (final) setTranscript((items) => [...items.slice(-499), { at: new Date(), name, text: text.trim() }]);
    if (captionTimerRef.current) clearTimeout(captionTimerRef.current);
    captionTimerRef.current = setTimeout(() => setCaption(null), 5000);
  }
  function toggleCaptions() {
    if (recognitionActiveRef.current) {
      recognitionActiveRef.current = false;
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setCaptioning(false);
      return;
    }
    const speechWindow = window as unknown as { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      window.alert("Live captions are not supported by this browser. Use the latest Chrome or Edge.");
      return;
    }
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = captionLanguage;
    recognition.onresult = (event) => {
      let text = "";
      let final = false;
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        text += event.results[index][0].transcript;
        final ||= event.results[index].isFinal;
      }
      if (!text.trim()) return;
      const data = { name: localParticipant.name || "Speaker", text: text.trim(), final };
      showCaption(data.name, data.text, data.final);
      sendCaption(new TextEncoder().encode(JSON.stringify(data)), { reliable: false });
    };
    recognition.onend = () => {
      if (recognitionActiveRef.current) setTimeout(() => { try { recognition.start(); } catch {} }, 250);
    };
    recognition.onerror = () => setCaptioning(false);
    recognitionRef.current = recognition;
    recognitionActiveRef.current = true;
    recognition.start();
    setCaptioning(true);
  }

  function downloadTranscript() {
    if (!transcript.length) return;
    const body = transcript.map((item) => `[${item.at.toLocaleTimeString("en-IN")}] ${item.name}: ${item.text}`).join("\n");
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob([body], { type: "text/plain;charset=utf-8" }));
    anchor.download = `${room}-transcript.txt`;
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  }

  async function toggleBackgroundBlur() {
    if (!supportsBackgroundProcessors()) {
      window.alert("Background blur is not supported by this browser.");
      return;
    }
    let camera = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if (!(camera instanceof LocalVideoTrack)) {
      await localParticipant.setCameraEnabled(true);
      camera = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    }
    if (!(camera instanceof LocalVideoTrack)) return;
    if (!backgroundProcessorRef.current) {
      backgroundProcessorRef.current = BackgroundProcessor({ mode: "disabled" });
      await camera.setProcessor(backgroundProcessorRef.current);
    }
    const next = !backgroundBlur;
    await backgroundProcessorRef.current.switchTo(next ? { mode: "background-blur", blurRadius: 10 } : { mode: "disabled" });
    setBackgroundBlur(next);
  }

  async function startLocalRecording() {
    if (!navigator.mediaDevices.getDisplayMedia || !window.MediaRecorder) {
      window.alert("Local recording is not supported by this browser.");
      return;
    }
    if (!window.confirm("Start recording? Confirm that everyone has been informed and has consented where required.")) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const recorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus") ? { mimeType: "video/webm;codecs=vp9,opus" } : undefined);
      recordingChunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) recordingChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const anchor = document.createElement("a");
        anchor.href = URL.createObjectURL(new Blob(recordingChunksRef.current, { type: recorder.mimeType || "video/webm" }));
        anchor.download = `${room}-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.webm`;
        anchor.click();
        URL.revokeObjectURL(anchor.href);
        setLocalRecording(false);
        void localParticipant.setAttributes({ recording: "0" });
      };
      stream.getVideoTracks()[0].addEventListener("ended", () => { if (recorder.state !== "inactive") recorder.stop(); });
      recordingStreamRef.current = stream;
      recorderRef.current = recorder;
      recorder.start(1000);
      setLocalRecording(true);
      void localParticipant.setAttributes({ recording: "1" });
    } catch {
      setLocalRecording(false);
    }
  }

  function stopLocalRecording() {
    if (recorderRef.current?.state !== "inactive") recorderRef.current?.stop();
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  }
  function toggleHand() {
    localParticipant.setAttributes({ hand: handUp ? "0" : "1" });
  }

  // Keep auto layout stable: active-speaker changes must not switch the entire stage
  // between grid and focus repeatedly while audio settles during startup.
  const screen = tracks.find((t) => t.source === Track.Source.ScreenShare);
  const pastor = tracks.find(
    (t) => t.source === Track.Source.Camera && roleOf(t.participant) === "pastor",
  );
  const lyricist = participants.find(
    (p) => ["lyrics", "admin", "pastor"].includes(roleOf(p)) && p.attributes?.slide,
  );
  const pinned = tracks.find(
    (t) => t.source === Track.Source.Camera && t.participant.identity === pinnedIdentity,
  );
  const spotlighted = tracks.find(
    (t) => t.source === Track.Source.Camera && t.participant.identity === rs.spotlight,
  );
  const activeSpeaker = tracks.find(
    (t) => t.source === Track.Source.Camera && t.participant.identity === activeSpeakers[0]?.identity,
  );
  const stableFocus = pinned ?? spotlighted ?? screen ?? pastor;
  const primary = stableFocus ?? activeSpeaker;
  const focus = layout === "grid" ? undefined : layout === "auto" ? stableFocus : primary;
  const rest = tracks.filter((t) => t !== focus);

  const PAGE = 12;
  const pages = Math.max(1, Math.ceil(tracks.length / PAGE));
  const currentPage = Math.min(page, pages - 1);
  const pageTracks = useMemo(
    () => tracks.slice(currentPage * PAGE, currentPage * PAGE + PAGE),
    [tracks, currentPage],
  );

  async function host(path: string, identity?: string) {
    const response = await fetch(`${API}/api/host/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session}`,
      },
      body: JSON.stringify({ room, identity }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Host action failed");
    return data;
  }

  async function muteEveryone() {
    setMutingAll(true);
    setHostNotice("");
    try {
      const result = await host("mute-all") as { muted?: number };
      setHostNotice(result.muted ? `Muted and locked ${result.muted} microphone${result.muted === 1 ? "" : "s"}.` : "Microphones are locked; nobody can unmute.");
    } catch (error) {
      setHostNotice(error instanceof Error ? error.message : "Unable to mute everyone.");
    } finally {
      setMutingAll(false);
    }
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

  async function setting(body: { locked?: boolean; waiting?: boolean; spotlight?: string }) {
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

  async function admit(rid: string, allow: boolean) {
    await fetch(`${API}/api/host/admit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session}` },
      body: JSON.stringify({ rid, allow }),
    });
    setQueue((q) => q.filter((x) => x.rid !== rid));
  }

  const hands = participants.filter((p) => p.attributes?.hand === "1");
  const recordingVisible = localRecording || participants.some((p) => p.attributes?.recording === "1");
  const qualityLabel =
    connectionQuality === ConnectionQuality.Poor
      ? "Poor connection"
      : connectionQuality === ConnectionQuality.Good
        ? "Good connection"
        : connectionQuality === ConnectionQuality.Excellent
          ? "Excellent connection"
          : "Connecting";
  const qualityTone =
    connectionQuality === ConnectionQuality.Poor
      ? "bg-[#A32D2D] text-white"
      : connectionQuality === ConnectionQuality.Good
        ? "bg-[#4a4124] text-[#F2E3B3]"
        : "bg-white/10 text-white";
  const controlButton =
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#2a302d] px-3 py-2 text-sm font-semibold text-white transition hover:bg-[#3a433f] focus:outline-none focus:ring-2 focus:ring-[#7FC4A0] sm:px-4";
  const activeControl = "srwc-control-active";
  const menuItem =
    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10";

  function togglePanel(next: NonNullable<typeof panel>) {
    setPanel(panel === next ? null : next);
    setMoreOpen(false);
    setReactionsOpen(false);
  }

  const panelTitle = panel === "chat" ? "Meeting chat" : panel === "people" ? "People" : panel === "bible" ? "Bible" : panel === "whiteboard" ? "Whiteboard" : panel === "rooms" ? "Prayer rooms" : panel === "poll" ? "Poll" : panel === "offering" ? "Offering" : panel === "lyrics" ? "Lyrics" : panel === "host" ? "Host controls" : "";

  return (
    <div className="meeting-shell relative flex h-full min-h-0 flex-col overflow-hidden bg-[#0b0d0c] text-white">
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#0b0d0c] px-2 py-2 sm:gap-3 sm:bg-[#171c19] sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#1F4D3A] text-lg">✝</div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">SRWC Meeting</p>
            <p className="truncate text-xs text-neutral-400">{room}</p>
          </div>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-1 overflow-hidden text-xs sm:gap-2">
          <span className={`min-w-7 shrink-0 rounded-full px-2.5 py-1 text-center font-semibold sm:min-w-36 ${qualityTone}`} title={qualityLabel}>▮▮▮ <span className="hidden sm:inline">{qualityLabel}</span></span>
          {(rs.recording || recordingVisible) && <span className="shrink-0 rounded-full bg-[#A32D2D] px-2.5 py-1 font-semibold">● Recording</span>}
          {rs.mics_locked && !isAdmin && <span className="hidden shrink-0 rounded-full bg-[#4a4124] px-2.5 py-1 text-[#F2E3B3] sm:inline">Host controls microphones</span>}
          {rs.locked && <span className="hidden shrink-0 rounded-full bg-white/10 px-2.5 py-1 sm:inline">🔒 Locked</span>}
          <span className="shrink-0 rounded-full bg-white/10 px-2.5 py-1 font-semibold">👥 {participants.length}</span>
          {hands.length > 0 && <span className="shrink-0 rounded-full bg-[#F2E3B3] px-2.5 py-1 font-semibold text-[#161A18]">✋ {hands.length}</span>}
        </div>
      </header>

      {conn === ConnectionState.Reconnecting && (
        <div className="bg-[#A32D2D] px-4 py-1 text-center text-sm">{t("Reconnecting…")}</div>
      )}
      <BreakoutBar st={bo.st} go={bo.go} />
      {announcement && (
        <div className="bg-[#F2E3B3] px-4 py-1 text-center text-sm text-[#161A18]">
          📌 {announcement}
        </div>
      )}

      <div className="flex min-h-0 flex-1 items-stretch overflow-hidden">
        <div className="meeting-stage flex h-full min-h-0 w-full min-w-0 flex-1 flex-col bg-[#0b0d0c] sm:bg-[#111512]">
          {lyricist ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:p-4">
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
            <div className={`flex min-h-0 flex-1 gap-3 p-3 md:p-4 ${layout === "sidebar" ? "flex-row" : "flex-col"}`}>
              <div className="min-h-0 flex-1 overflow-hidden rounded-2xl ring-2 ring-[#F2E3B3]/70">
                <FocusLayout trackRef={focus} />
              </div>
              {layout !== "speaker" && (
                <div className={layout === "sidebar" ? "w-28 shrink-0 sm:w-40 md:w-52" : "h-28"}>
                  <CarouselLayout tracks={rest}>
                    <ParticipantTile />
                  </CarouselLayout>
                </div>
              )}
            </div>
          ) : (
            <div className="min-h-0 flex-1 p-3 md:p-4">
              <GridLayout tracks={pageTracks}>
                <ParticipantTile />
              </GridLayout>
              {pages > 1 && (
                <div className="flex justify-center gap-3 pt-1 text-sm">
                  <button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
                    ‹
                  </button>
                  {currentPage + 1}/{pages}
                  <button
                    disabled={currentPage === pages - 1}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    ›
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {panel && (
          <aside className="absolute inset-x-2 bottom-24 top-16 z-40 flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#1b201e] shadow-2xl md:relative md:inset-auto md:z-auto md:w-96 md:shrink-0 md:rounded-none md:border-y-0 md:border-r-0 md:shadow-none">
            <div className="flex min-h-14 items-center justify-between border-b border-white/10 px-4">
              <h2 className="font-semibold text-white">{panelTitle}</h2>
              <button type="button" onClick={() => setPanel(null)} className="grid h-9 w-9 place-items-center rounded-full text-xl text-neutral-300 hover:bg-white/10 hover:text-white" aria-label={`Close ${panelTitle}`}>×</button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {panel === "chat" ? (
              <Chat style={{ height: "100%", minHeight: "20rem" }} />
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
            ) : panel === "whiteboard" ? (
              <Whiteboard canClear={isAdmin} />
            ) : panel === "host" ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button className={menuItem} disabled={mutingAll} onClick={() => void muteEveryone()}>🔇 {mutingAll ? "Muting…" : "Mute all"}</button>
                  <button className={menuItem} onClick={() => setting({ locked: !rs.locked })}>{rs.locked ? "🔓 Unlock meeting" : "🔒 Lock meeting"}</button>
                  <button className={menuItem} onClick={() => setting({ waiting: !rs.waiting })}>{rs.waiting ? "Disable lobby" : "Enable lobby"}</button>
                  <button className={menuItem} onClick={() => post("mics", { room, locked: !rs.mics_locked })}>{rs.mics_locked ? "Allow everyone to unmute" : "Lock microphones"}</button>
                  <button className={`${menuItem} ${localRecording ? "bg-[#A32D2D]" : ""} sm:col-span-2`} onClick={() => localRecording ? stopLocalRecording() : void startLocalRecording()}>{localRecording ? "⏹ Save local recording" : "● Record locally (free)"}</button>
                  <button className="flex w-full items-center gap-3 rounded-xl bg-[#6f281f] px-3 py-2.5 text-left text-sm font-semibold text-white hover:bg-[#8a3025] sm:col-span-2" onClick={() => { if (window.confirm("Suspend participant activity and lock the meeting?")) void Promise.all([setting({ locked: true, waiting: true }), post("mics", { room, locked: true }), host("mute-all")]); }}>⚠ Suspend participant activity</button>
                  <button
                    className={`${menuItem} bg-[#A32D2D] hover:bg-[#c43b3b] sm:col-span-2`}
                    onClick={() => {
                      if (window.confirm("End this meeting for everyone? All participants will be disconnected.")) {
                        void post("end", { room });
                      }
                    }}
                  >
                    ☎ End meeting for everyone
                  </button>
                  {hostNotice && <p className="rounded-xl bg-white/10 px-3 py-2 text-sm text-white sm:col-span-2" role="status">{hostNotice}</p>}
                </div>
                {queue.length > 0 && <div><p className="mb-2 font-semibold text-[#F2E3B3]">Waiting to join ({queue.length})</p><div className="space-y-2">{queue.map((q) => <div key={q.rid} className="flex items-center gap-2 rounded-xl bg-white/5 p-2"><span className="flex-1 truncate">{q.name}</span><button className="rounded-lg bg-[#1F4D3A] px-3 py-1.5 text-sm" onClick={() => admit(q.rid, true)}>Admit</button><button className="rounded-lg bg-[#A32D2D] px-3 py-1.5 text-sm" onClick={() => admit(q.rid, false)}>Deny</button></div>)}</div></div>}
              </div>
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
                  <li key={p.identity} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 basis-32 truncate">
                      {p.attributes?.hand === "1" && "✋ "}
                      {p.name || p.identity}
                      <span className="ml-1 text-xs text-[#7FC4A0]">
                        {roleOf(p)}
                      </span>
                    </span>
                    <button
                      className={`rounded-lg px-2 py-1 text-xs ${pinnedIdentity === p.identity ? "srwc-choice-active" : "border border-white/20"}`}
                      onClick={() => setPinnedIdentity(pinnedIdentity === p.identity ? "" : p.identity)}
                    >
                      {pinnedIdentity === p.identity ? "Unpin" : "Pin"}
                    </button>
                    {isAdmin && (
                      <button
                        className={`rounded-lg px-2 py-1 text-xs ${rs.spotlight === p.identity ? "srwc-choice-active" : "border border-white/20"}`}
                        onClick={() => setting({ spotlight: rs.spotlight === p.identity ? "" : p.identity })}
                      >
                        {rs.spotlight === p.identity ? "Remove spotlight" : "Spotlight"}
                      </button>
                    )}
                    {isAdmin && !p.isLocal && rs.mics_locked && (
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
            </div>
          </aside>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-3 bottom-24 z-[60] flex flex-col-reverse items-center gap-2" aria-live="polite" aria-atomic="false">
        {floating.map((f) => (
          <span key={f.id} className="srwc-reaction inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border border-[#F2E3B3]/50 bg-[#1F4D3A] px-5 py-2.5 text-base font-bold text-white shadow-2xl sm:text-lg">
            <span className="text-2xl" aria-hidden="true">{f.icon}</span>
            <span className="truncate">{f.label}</span>
          </span>
        ))}
      </div>

      {caption && <div className="pointer-events-none absolute inset-x-4 bottom-28 z-[55] flex justify-center" aria-live="polite"><p className="max-w-2xl rounded-xl bg-black/80 px-4 py-2 text-center text-base text-white shadow-xl"><strong>{caption.name}:</strong> {caption.text}</p></div>}

      <footer className="relative z-50 flex min-h-20 shrink-0 items-center gap-1 border-t border-white/10 bg-[#0b0d0c] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:gap-2 sm:bg-[#171c19] sm:px-3">
        <div className="grid w-full grid-cols-4 gap-1 md:hidden" aria-label="Meeting controls">
          <button type="button" onClick={() => void localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-sm font-medium text-white active:bg-white/10" aria-pressed={isMicrophoneEnabled}>
            <span className={`grid h-8 w-8 place-items-center rounded-full text-lg ${isMicrophoneEnabled ? "bg-white/10" : "bg-[#A32D2D]"}`} aria-hidden="true">{isMicrophoneEnabled ? "🎙" : "🔇"}</span><span>{isMicrophoneEnabled ? "Mute" : "Unmute"}</span>
          </button>
          <button type="button" onClick={() => void localParticipant.setCameraEnabled(!isCameraEnabled)} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-sm font-medium text-white active:bg-white/10" aria-pressed={isCameraEnabled}>
            <span className={`grid h-8 w-8 place-items-center rounded-full text-lg ${isCameraEnabled ? "bg-white/10" : "bg-[#A32D2D]"}`} aria-hidden="true">{isCameraEnabled ? "▣" : "▧"}</span><span>{isCameraEnabled ? "Stop video" : "Start video"}</span>
          </button>
          <button type="button" onClick={() => { setMoreOpen(!moreOpen); setReactionsOpen(false); }} className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-sm font-medium ${moreOpen ? "bg-white/10 text-[#F2E3B3]" : "text-white"}`} aria-expanded={moreOpen}>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-xl" aria-hidden="true">•••</span><span>More</span>{isAdmin && queue.length > 0 && <span className="absolute right-2 top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#A32D2D] px-1 text-xs font-bold text-white">{queue.length}</span>}
          </button>
          <button type="button" onClick={() => room_.disconnect()} className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-sm font-semibold text-[#ff8d8d] active:bg-red-950/50" title="Leave meeting">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#A32D2D] text-lg text-white" aria-hidden="true">☎</span><span>Leave</span>
          </button>
        </div>
        {reactionsOpen && (
          <div className="absolute bottom-full left-1/2 z-[70] mb-3 w-[min(22rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-white/15 bg-[#242a27] p-2 text-white shadow-2xl" role="menu" aria-label="Church reactions">
            <p className="px-3 pb-2 pt-1 text-sm font-semibold text-neutral-300">Send a reaction</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {REACTIONS.map((reaction) => (
                <button
                  key={reaction.label}
                  type="button"
                  role="menuitem"
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-semibold text-white transition hover:bg-white/10 focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#F2E3B3]"
                  onClick={() => { react(reaction); setReactionsOpen(false); }}
                >
                  <span className="text-xl" aria-hidden="true">{reaction.icon}</span>
                  {reaction.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="hidden w-40 min-w-0 shrink-0 lg:block">
          <p className="truncate text-sm font-semibold">{room}</p>
          <p className="text-xs text-neutral-400">{participants.length} {t("online")}</p>
        </div>

        <div className="contents min-w-0 flex-1 overflow-visible md:block">
          <div className="contents min-w-0 items-center justify-center gap-2 md:flex">
        <div className="contents shrink-0 items-center gap-2 md:flex">
          <button className={`${controlButton} reaction-trigger hidden shrink-0 md:inline-flex`} onClick={() => { setReactionsOpen(!reactionsOpen); setMoreOpen(false); }} aria-expanded={reactionsOpen} aria-haspopup="menu" title="Send a church reaction">🙌 <span>Reactions</span></button>
          <div className="hidden md:block"><ControlBar className="srwc-core-controls" variation="minimal" controls={{ chat: false, leave: false, screenShare: role !== "member" }} /></div>
          <button className={`${controlButton} hidden md:inline-flex ${handUp ? activeControl : ""}`} onClick={toggleHand} title={handUp ? "Lower hand" : "Raise hand"}>
            ✋ <span className="hidden xl:inline">{handUp ? "Lower" : "Raise"}</span>
          </button>
        </div>

        <div className="contents shrink-0 items-center gap-2 md:flex">
          <button className={`${controlButton} hidden md:inline-flex ${panel === "chat" ? activeControl : ""}`} onClick={() => togglePanel("chat")} title="Chat">💬 <span className="hidden lg:inline">Chat{chatMessages.length ? ` (${chatMessages.length})` : ""}</span></button>
          <button className={`${controlButton} hidden md:inline-flex ${panel === "people" ? activeControl : ""}`} onClick={() => togglePanel("people")} title="People">👥 <span className="hidden lg:inline">People</span></button>
          <button className={`${controlButton} hidden md:inline-flex ${panel === "bible" ? activeControl : ""}`} onClick={() => togglePanel("bible")} title="Bible">📖 <span className="hidden lg:inline">Bible</span></button>
          {isAdmin && <button className={`${controlButton} hidden md:inline-flex ${panel === "host" ? activeControl : ""}`} onClick={() => togglePanel("host")} title="Host controls">🛡 <span className="hidden xl:inline">Host</span>{queue.length > 0 && <span className="rounded-full bg-[#F2E3B3] px-1.5 text-xs text-[#161A18]">{queue.length}</span>}</button>}
          <div className="relative">
            <button className={`${controlButton} hidden md:inline-flex ${moreOpen ? activeControl : ""}`} onClick={() => { setMoreOpen(!moreOpen); setReactionsOpen(false); }} aria-expanded={moreOpen} title="Meeting menu">☰ <span>Menu</span></button>
            {moreOpen && (
              <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-2 z-[80] max-h-[65dvh] w-[min(16rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-white/10 bg-[#242a27] p-2 shadow-2xl sm:right-3">
                <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-neutral-400 md:hidden">Meeting</p>
                <button className={`${menuItem} md:hidden`} onClick={() => { setMoreOpen(false); setReactionsOpen(true); }}>🙌 Reactions</button>
                <button className={`${menuItem} md:hidden`} onClick={() => togglePanel("chat")}>💬 Chat{chatMessages.length ? ` (${chatMessages.length})` : ""}</button>
                <button className={`${menuItem} md:hidden`} onClick={() => togglePanel("people")}>👥 People</button>
                <button className={`${menuItem} md:hidden`} onClick={() => togglePanel("bible")}>📖 Bible</button>
                <button className={`${menuItem} md:hidden`} onClick={() => togglePanel("whiteboard")}>✏️ Whiteboard</button>
                <button className={`${menuItem} md:hidden`} onClick={() => { toggleHand(); setMoreOpen(false); }}>✋ {handUp ? "Lower hand" : "Raise hand"}</button>
                {isAdmin && <button className={`${menuItem} md:hidden`} onClick={() => togglePanel("host")}>🛡 Host controls{queue.length ? ` (${queue.length})` : ""}</button>}
                {role !== "member" && <button className={`${menuItem} md:hidden`} onClick={() => { void localParticipant.setScreenShareEnabled(!localParticipant.isScreenShareEnabled); setMoreOpen(false); }}>▣ {localParticipant.isScreenShareEnabled ? "Stop sharing" : "Share screen"}</button>}
                <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-neutral-400">Layout</p>
                <div className="grid grid-cols-2 gap-1 px-1 pb-2">
                  {(["auto", "grid", "speaker", "sidebar"] as MeetingLayout[]).map((mode) => (
                    <button key={mode} className={`rounded-lg px-2 py-2 text-sm font-medium capitalize ${layout === mode ? "srwc-control-active" : "bg-white/5 text-white hover:bg-white/10"}`} onClick={() => { setLayout(mode); setMoreOpen(false); }}>{mode}</button>
                  ))}
                </div>
                <p className="border-t border-white/10 px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-neutral-400">Devices</p>
                <MediaDeviceMenu kind="audioinput" requestPermissions className={menuItem}>🎙 Microphone</MediaDeviceMenu>
                <MediaDeviceMenu kind="videoinput" requestPermissions className={menuItem}>📷 Camera</MediaDeviceMenu>
                <MediaDeviceMenu kind="audiooutput" requestPermissions className={menuItem}>🔊 Speaker</MediaDeviceMenu>
                <p className="border-t border-white/10 px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-neutral-400">Meeting tools</p>
                <label className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-white"><span>Caption language</span><select className="rounded-lg bg-white/10 px-2 py-1.5 text-white" value={captionLanguage} disabled={captioning} onChange={(event) => setCaptionLanguage(event.target.value)}><option className="text-black" value="en-IN">English</option><option className="text-black" value="te-IN">తెలుగు</option><option className="text-black" value="hi-IN">हिन्दी</option></select></label>
                <button className={menuItem} onClick={() => { toggleCaptions(); setMoreOpen(false); }}>CC {captioning ? "Stop live captions" : "Start live captions"}</button>
                <button className={menuItem} disabled={!transcript.length} onClick={() => { downloadTranscript(); setMoreOpen(false); }}>↓ Download transcript{transcript.length ? ` (${transcript.length})` : ""}</button>
                <button className={menuItem} onClick={() => { void toggleBackgroundBlur(); setMoreOpen(false); }}>◉ {backgroundBlur ? "Disable background blur" : "Blur background"}</button>
                <button className={menuItem} onClick={() => togglePanel("whiteboard")}>✏️ Whiteboard</button>
                <button className={menuItem} onClick={() => { setLowData(!lowData); setMoreOpen(false); }}>📶 {lowData ? "Disable low-data mode" : "Low-data mode"}</button>
                <button className={menuItem} onClick={() => togglePanel("poll")}>📊 Poll{poll?.open && poll.mine === null ? " • New" : ""}</button>
                <button className={menuItem} onClick={() => togglePanel("offering")}>♡ Offering</button>
                {(isAdmin || role === "pastor") && <button className={menuItem} onClick={() => togglePanel("rooms")}>🙏 Prayer rooms</button>}
                {(isAdmin || role === "lyrics") && <button className={menuItem} onClick={() => togglePanel("lyrics")}>🎼 Lyrics control</button>}
                {(isAdmin || role === "singer") && <button className={menuItem} onClick={() => { void toggleMusic(); setMoreOpen(false); }}>🎵 {music ? "Music mode on" : "Music mode"}</button>}
                <a className={menuItem} target="_blank" rel="noreferrer" href={whatsappLink(`Join SRWC: ${location.origin}/join/${room}`)} onClick={() => setMoreOpen(false)}>🔗 {t("Invite")}</a>
              </div>
            )}
          </div>
          <button type="button" onClick={() => room_.disconnect()} className="hidden min-h-11 items-center justify-center rounded-full bg-[#A32D2D] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#c43b3b] md:inline-flex" title="Leave meeting">☎ <span className="hidden lg:inline">Leave</span></button>
        </div>
          </div>
        </div>
      </footer>
      <RoomAudioRenderer />
    </div>
  );
}

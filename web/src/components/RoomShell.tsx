"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LiveKitRoom } from "@livekit/components-react";
import Meeting from "@/components/Meeting";
import { useT } from "@/lib/i18n";
import "@livekit/components-styles";

export type Conn = { token: string; url: string; role: string; room: string };

function PreJoinCheck({
  onJoin,
  onCancel,
}: {
  onJoin: (c: { video: boolean; audio: boolean }) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camOn, setCamOn] = useState(true);
  const [micOn, setMicOn] = useState(true);
  const [hasCam, setHasCam] = useState(false);
  const [hasMic, setHasMic] = useState(false);
  const [level, setLevel] = useState(0);
  const [note, setNote] = useState("Checking camera and mic…");

  useEffect(() => {
    let raf = 0;
    let ctx: AudioContext | null = null;
    let dead = false;

    async function start() {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          /* no devices or permission denied */
        }
      }
      if (dead) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      if (!stream) {
        setNote("Camera and mic blocked. Allow access in the browser, or join without them.");
        setCamOn(false);
        setMicOn(false);
        return;
      }
      streamRef.current = stream;
      const cam = stream.getVideoTracks().length > 0;
      const mic = stream.getAudioTracks().length > 0;
      setHasCam(cam);
      setHasMic(mic);
      setCamOn(cam);
      setMicOn(mic);
      setNote(cam && mic ? "Looks good." : "Some devices not found.");
      if (videoRef.current && cam) videoRef.current.srcObject = stream;
      if (mic) {
        ctx = new AudioContext();
        const an = ctx.createAnalyser();
        an.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Uint8Array(an.frequencyBinCount);
        const tick = () => {
          an.getByteTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
          setLevel(Math.min(100, peak * 2.2));
          raf = requestAnimationFrame(tick);
        };
        tick();
      }
    }
    start();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ctx?.close();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function join() {
    // Release devices so LiveKit can open them.
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onJoin({ video: camOn && hasCam, audio: micOn && hasMic });
  }

  const tog = (on: boolean) =>
    `rounded-lg border px-3 py-2 text-sm font-medium ${
      on
        ? "border-[#1F4D3A] bg-[#1F4D3A] text-white"
        : "border-neutral-300 bg-white text-neutral-700"
    } disabled:opacity-40`;

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-[#FAF7F0] p-3 text-neutral-800 sm:p-4">
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-neutral-200 bg-white p-4 shadow-[0_20px_60px_rgba(31,77,58,0.12)] sm:p-6">
        <div><p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Device check</p><h1 className="mt-1 text-2xl font-bold text-[#1F4D3A]">{t("Check before joining")}</h1></div>
        <div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-[#161A18]">
          {camOn && hasCam ? (
            <video ref={videoRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
          ) : (
            <span className="text-sm text-neutral-300">Camera off</span>
          )}
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-[#1F4D3A]">{t("Mic level")}</p>
          <div className="h-2 overflow-hidden rounded bg-neutral-200">
            <div className="h-full bg-[#3E8B67] transition-[width]" style={{ width: `${micOn ? level : 0}%` }} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className={tog(camOn)} disabled={!hasCam} onClick={() => setCamOn(!camOn)}>
            {camOn ? t("Camera on") : t("Camera off")}
          </button>
          <button className={tog(micOn)} disabled={!hasMic} onClick={() => setMicOn(!micOn)}>
            {micOn ? t("Mic on") : t("Mic off")}
          </button>
        </div>
        <p className="text-sm text-neutral-600">{note}</p>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button
            className="min-h-11 flex-1 rounded-xl bg-[#163d30] py-2 font-semibold text-white shadow-sm hover:bg-[#2c7354]"
            onClick={join}
          >
            {t("Join now")}
          </button>
          <button
            className="min-h-11 rounded-xl border border-[#A32D2D]/50 bg-white px-4 py-2 font-semibold text-[#A32D2D] hover:bg-red-50"
            onClick={onCancel}
          >
            {t("Cancel")}
          </button>
        </div>
      </div>
    </main>
  );
}

export default function RoomShell({
  conn,
  session,
  onLeave,
}: {
  conn: Conn;
  session: string;
  onLeave: () => void;
}) {
  const [cur, setCur] = useState<Conn>(conn);
  const [choice, setChoice] = useState<{ video: boolean; audio: boolean } | null>(null);
  const [roomError, setRoomError] = useState("");
  const roomOptions = useMemo(
    () => ({ adaptiveStream: true, dynacast: true, publishDefaults: { simulcast: true } }),
    [],
  );

  if (!choice) return <PreJoinCheck onJoin={setChoice} onCancel={onLeave} />;

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-[#0b0d0c]" data-lk-theme="default">
      <LiveKitRoom
        key={cur.room}
        serverUrl={cur.url}
        token={cur.token}
        connect
        video={choice.video}
        audio={choice.audio}
        options={roomOptions}
        onError={(error) => setRoomError(error.message || "Unable to connect to the meeting server")}
        onDisconnected={onLeave}
      >
        {roomError && (
          <div className="absolute inset-x-4 top-4 z-[60] rounded-xl bg-[#A32D2D] px-4 py-3 text-center text-sm font-semibold text-white shadow-lg" role="alert">
            Meeting connection failed: {roomError}
          </div>
        )}
        <Meeting
          room={cur.room}
          role={cur.role}
          session={session}
          token={cur.token}
          onSwitch={setCur}
        />
      </LiveKitRoom>
    </div>
  );
}

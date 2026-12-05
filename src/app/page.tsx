"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import styles from "./page.module.css";

type AdmissionAction = "create" | "join";

export default function Home() {
  const [roomCode, setRoomCode] = useState("");
  const [showJoin, setShowJoin] = useState(false);
  const [pending, setPending] = useState<AdmissionAction | null>(null);
  const [error, setError] = useState<{ action: AdmissionAction; message: string } | null>(null);
  const roomCodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showJoin) roomCodeRef.current?.focus();
  }, [showJoin]);

  useEffect(() => {
    function restoreActions(event: PageTransitionEvent) {
      if (event.persisted) setPending(null);
    }

    window.addEventListener("pageshow", restoreActions);
    return () => window.removeEventListener("pageshow", restoreActions);
  }, []);

  async function enterRoom(action: AdmissionAction) {
    if (pending) return;

    setPending(action);
    setError(null);
    let message = action === "create"
      ? "Couldn’t start a room. Try again."
      : "Couldn’t join the room. Try again.";

    try {
      const response = action === "create"
        ? await fetch("/api/rooms", { method: "POST" })
        : await fetch("/api/rooms/join", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ roomCode: roomCode.trim() }),
          });
      const data = await response.json().catch(() => null) as { roomCode?: unknown; error?: unknown } | null;
      if (response.ok && typeof data?.roomCode === "string" && data.roomCode) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Send the freshly set HttpOnly capability cookie on a new page request.
        window.location.assign(`/room/${encodeURIComponent(data.roomCode)}`);
        return;
      }
      if (typeof data?.error === "string" && data.error) message = data.error;
    } catch {
      // Keep the action-specific message if the request couldn't reach the server.
    }
    setError({ action, message });
    setPending(null);
  }

  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (roomCode.trim()) void enterRoom("join");
  }

  const joinError = error?.action === "join" ? error.message : null;
  const pendingLabel = pending === "create" ? "Creating room…" : "Joining room…";

  return (
    <main className={styles.hero}>
      <section className={styles.card} aria-labelledby="home-title">
        <div className={styles.welcome}>
          <span className={styles.badge}>Photo strip · for two</span>
          <h1 className={styles.title} id="home-title">Photobooth</h1>
          <p className={styles.subtitle}>One photo strip, both of you in it, taken from two places at once.</p>

          <div className={styles.actions}>
            <Button className={styles.action} disabled={pending !== null} onClick={() => void enterRoom("create")}>
              {pending === "create" ? pendingLabel : "Start a room"}
              {pending === "create" ? <Spinner /> : <span className={styles.actionHint}>with your partner</span>}
            </Button>
            {error?.action === "create" && <p className={styles.error} role="alert">{error.message}</p>}

            <Button
              variant="secondary"
              className={`${styles.action} ${styles.joinToggle}`}
              disabled={pending !== null}
              aria-expanded={showJoin}
              aria-controls="join-room"
              onClick={() => setShowJoin(!showJoin)}
            >
              Join a room
              <span className={styles.actionHint}>with a code</span>
            </Button>

            <form id="join-room" className={styles.joinForm} hidden={!showJoin} onSubmit={handleJoin}>
              <label className={styles.codeLabel} htmlFor="room-code">Room code</label>
              <div className={styles.codeEntry}>
                <input
                  id="room-code"
                  className={`${styles.codeInput} booth-focus`}
                  ref={roomCodeRef}
                  value={roomCode}
                  onChange={(event) => {
                    setRoomCode(event.target.value.toUpperCase());
                    if (joinError) setError(null);
                  }}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={20}
                  placeholder="MOON-47"
                  readOnly={pending !== null}
                  aria-describedby={joinError ? "join-error" : undefined}
                />
                <Button variant="secondary" type="submit" disabled={!roomCode.trim() || pending !== null}>
                  {pending === "join" ? <>Joining… <Spinner /></> : "Join room"}
                </Button>
              </div>
              {joinError && <p className={styles.error} id="join-error" role="alert">{joinError}</p>}
            </form>

            <span className="sr-only" role="status">{pending ? pendingLabel : ""}</span>
          </div>

          <p className={styles.note}>Rooms are private and close 30 minutes after creation.</p>
        </div>
        <SampleStrip />
      </section>
    </main>
  );
}

function Spinner() {
  return (
    <svg className="shrink-0 motion-safe:animate-spin" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="2" opacity="0.25" />
      <path d="M8 2a6 6 0 0 1 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SampleStrip() {
  return (
    <div className={styles.art} aria-hidden="true">
      <div className={styles.dispenser} />
      <div className={styles.strip}>
        <svg className="block w-full" viewBox="0 0 200 488" fill="none">
          <defs>
            <g id="strip-left-portrait">
              <path d="M15 124c1-24 17-39 42-39 27 0 45 14 49 39Z" fill="#8a435d" />
              <path d="M53 77h16v14l-8 6-8-6Z" fill="#a45c52" />
              <path d="M29 51c0-21 12-32 29-32 17 0 30 9 30 27 0 10-6 19-9 24L32 68Z" fill="#2e212b" />
              <path d="M37 50c10 0 23-8 28-14 3 6 8 10 16 11v12c0 18-10 29-22 29S37 77 37 59Z" fill="#c8806b" />
              <path d="M43 59h12m9 0h11m-20 0c2-3 7-3 9 0m-12 15c3 3 9 3 12 0" stroke="#38232c" strokeWidth="2" strokeLinecap="round" />
              <path d="M40 54h15v8a4 4 0 0 1-4 4h-5a6 6 0 0 1-6-6v-6Zm24 0h15v6a6 6 0 0 1-6 6h-5a4 4 0 0 1-4-4v-8Z" stroke="#38232c" strokeWidth="1.5" />
              <path d="m36 100-5 24m56-24 5 24" stroke="#74344c" strokeWidth="2" />
            </g>
            <g id="strip-right-portrait">
              <path d="M111 85c10-12 3-19 6-37 3-18 14-27 30-27 19 0 32 13 32 32 0 20 7 27 10 33-23 12-53 13-78-1Z" fill="#322636" />
              <path d="M100 124c3-24 21-39 48-39 25 0 42 15 44 39Z" fill="#f9e5c8" />
              <path d="M139 76h16v13c-1 9-15 9-16 0Z" fill="#b98265" />
              <path d="M125 55c11-3 20-12 23-20 5 8 11 12 21 15v10c0 17-11 28-22 28-12 0-22-11-22-28Z" fill="#e6b08a" />
              <path d="M132 60c2-2 4-2 6 0m17 0c2-2 4-2 6 0m-19 12c3 3 8 3 11 0" stroke="#47303a" strokeWidth="2" strokeLinecap="round" />
              <circle cx="126" cy="68" r="2.5" fill="#ffe2a1" />
              <circle cx="169" cy="68" r="2.5" fill="#ffe2a1" />
              <path d="m119 102-4 22m62-22 4 22" stroke="#e2bc98" strokeWidth="2" />
            </g>
          </defs>

          <svg width="200" height="116" viewBox="0 0 200 116">
            <path d="M0 0h200v116H0Z" fill="#f5d4ad" />
            <circle cx="101" cy="46" r="32" fill="#ffe6ba" />
            <path d="M0 86C33 66 64 70 100 91c34-14 64-17 100-5v30H0Z" fill="#df9e8b" />
            <use href="#strip-left-portrait" />
            <use href="#strip-right-portrait" />
          </svg>
          <svg y="124" width="200" height="116" viewBox="0 0 200 116">
            <path d="M0 0h200v116H0Z" fill="#bcb4d9" />
            <path d="M17 19h48v64H17zm116 0h48v64h-48z" fill="#d9d0ec" />
            <use href="#strip-left-portrait" transform="translate(11 2) rotate(-8 60 83)" />
            <use href="#strip-right-portrait" transform="translate(-5 -3) rotate(9 148 83)" />
            <path d="M100 24v13m-6.5-6.5h13m76 19v9m-4.5-4.5h9" stroke="#fff3d4" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <svg y="248" width="200" height="116" viewBox="0 0 200 116">
            <path d="M0 0h200v116H0Z" fill="#e6aab1" />
            <path d="M39 116V59a61 61 0 0 1 122 0v57Z" fill="#f4c5c5" />
            <use href="#strip-right-portrait" transform="translate(-91 2) rotate(-7 146 80)" />
            <use href="#strip-left-portrait" transform="translate(87 7) rotate(11 60 80)" />
            <path d="M101 43c-7-6-13-11-9-16 3-4 7-1 9 2 2-3 7-6 10-2 4 5-3 11-10 16Z" fill="#984b61" />
          </svg>
          <svg y="372" width="200" height="116" viewBox="0 0 200 116">
            <path d="M0 0h200v116H0Z" fill="#aebec8" />
            <path d="M12 0v116m176 0V0M0 95h200" stroke="#ccd9db" strokeWidth="8" />
            <use href="#strip-left-portrait" transform="translate(14 9) rotate(13 60 79)" />
            <use href="#strip-right-portrait" transform="translate(-13 1) rotate(-11 148 79)" />
            <path d="m95 19 2 7m11 0 4-6m-11 3 2-9" stroke="#fff5da" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </svg>
        <span className={styles.stripCaption}>Four frames · two friends</span>
      </div>
    </div>
  );
}

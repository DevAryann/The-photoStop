"use client";

import { useState } from "react";

export default function Home() {
  const [roomCode, setRoomCode] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateRoom = async () => {
    // Prevent duplicate submissions
    if (isCreating) return;

    setIsCreating(true);
    setError(null);

    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to create room");
      }

      const data = await response.json();

      // Hard navigation ensures the browser sends the freshly-set HttpOnly
      // cookie on the next request (SPA router.push can race cookie commit
      // on mobile browsers, especially iOS Safari on LAN IP origins).
      window.location.assign(`/room/${data.roomCode}`);
    } catch (err) {
      console.error("Failed to create room:", err);
      setError(
        err instanceof Error ? err.message : "Failed to create room. Please try again."
      );
      setIsCreating(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();

    // Prevent duplicate submissions
    if (isJoining || roomCode.length === 0) return;

    setIsJoining(true);
    setError(null);

    try {
      const response = await fetch("/api/rooms/join", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          roomCode: roomCode.trim().toUpperCase(),
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Unable to join room");
      }

      const data = await response.json();

      // Hard navigation ensures the browser sends the freshly-set HttpOnly
      // cookie on the next request (SPA router.push can race cookie commit
      // on mobile browsers, especially iOS Safari on LAN IP origins).
      window.location.assign(`/room/${data.roomCode}`);
    } catch (err) {
      console.error("Failed to join room:", err);
      setError(
        err instanceof Error ? err.message : "Unable to join room. Please try again."
      );
      setIsJoining(false);
    }
  };

  const handleRoomCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Only allow alphanumeric and hyphen, uppercase
    const value = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    setRoomCode(value);
  };

  return (
    <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 sm:px-12 md:px-24">
      <div className="w-full max-w-md flex flex-col items-center gap-12">
        {/* Hero Section */}
        <div className="flex flex-col items-center gap-6 text-center">
          <div className="flex flex-col gap-3">
            <h1 className="text-[48px] leading-[56px] font-bold tracking-tight">
              Photobooth
            </h1>
            <p className="text-lg leading-7 text-[var(--text-secondary)]">
              Modern digital photobooth × nostalgic photo strip
            </p>
          </div>
          <p className="text-base leading-6 text-[var(--text-secondary)] max-w-[40ch]">
            Create a room and share the code with a friend. Capture six synchronized
            moments together, then you&apos;ll both see the same twelve photos.
            Inside the room, the classic four-photo strip editor offers filters,
            backgrounds, stickers, and a caption.
          </p>
        </div>

        {/* Actions */}
        <div className="w-full flex flex-col gap-6">
          {/* Error Message */}
          {error && (
            <div className="w-full p-4 rounded-lg bg-red-500/10 border border-red-500/20 text-red-500 text-sm text-center">
              {error}
            </div>
          )}

          {/* Primary Action: Create Room */}
          <button
            onClick={handleCreateRoom}
            disabled={isCreating}
            className="group w-full h-12 px-6 rounded-lg bg-gradient-to-r from-[var(--primary)] to-[var(--secondary)] text-[var(--text-primary)] text-sm font-semibold uppercase tracking-wide transition-transform hover:scale-[1.02] active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
          >
            {isCreating ? (
              <span className="flex items-center justify-center gap-2">
                <svg
                  className="animate-spin h-4 w-4"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Creating Room...
              </span>
            ) : (
              "Create a Room"
            )}
          </button>

          {/* Divider */}
          <div className="flex items-center gap-4">
            <div className="h-px flex-1 bg-[var(--border)]" />
            <span className="text-xs uppercase tracking-wider text-[var(--text-tertiary)] font-medium">
              or
            </span>
            <div className="h-px flex-1 bg-[var(--border)]" />
          </div>

          {/* Join Room */}
          <form onSubmit={handleJoinRoom} className="flex flex-col gap-3">
            <label htmlFor="room-code" className="sr-only">
              Room code
            </label>
            <input
              id="room-code"
              type="text"
              value={roomCode}
              onChange={handleRoomCodeChange}
              placeholder="Enter room code (e.g. MOON-47)"
              maxLength={20}
              className="w-full h-12 px-4 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] text-base placeholder:text-[var(--text-tertiary)] transition-colors focus:outline-none focus:border-[var(--primary)] focus:ring-[3px] focus:ring-[var(--primary)]/20"
            />
            <button
              type="submit"
              disabled={roomCode.length === 0 || isJoining}
              className="w-full h-12 px-6 rounded-lg bg-transparent border border-[var(--border-active)] text-[var(--text-primary)] text-sm font-semibold uppercase tracking-wide transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary)]/10 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-[var(--border-active)] disabled:hover:bg-transparent"
            >
              {isJoining ? (
                <span className="flex items-center justify-center gap-2">
                  <svg
                    className="animate-spin h-4 w-4"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  Joining...
                </span>
              ) : (
                "Join Room"
              )}
            </button>
          </form>
        </div>

        {/* Subtle Visual Indicator */}
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-[var(--text-secondary)] font-medium">
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0 opacity-50"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="3"
              width="12"
              height="10"
              rx="1"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.5" />
            <path d="M5 1.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <span>Rooms are private and close 30 minutes after creation.</span>
        </div>
      </div>
    </main>
  );
}


"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  Play,
  Pause,
  Volume2,
  Music2,
  Radio,
} from "lucide-react";


interface SynchronizedPlayerProps {
  channel: RealtimeChannel;
}

interface PlaybackEvent {
  action: "play" | "pause" | "seek";
  position: number;
  isPlaying: boolean;
  sentAt: number;
}

const TRACK = {
  id: "demo-track",
  title: "Together Demo Track",
  artist: "Sample Audio",
  src: "/audio/demo-track.mp3",
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

export default function SynchronizedPlayer({
  channel,
}: SynchronizedPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const pendingEventRef = useRef<PlaybackEvent | null>(null);
  const applyingRemoteEventRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [error, setError] = useState("");

  // Apply playback commands received from another participant.
  const applyRemoteEvent = useCallback(
    async (event: PlaybackEvent) => {
      const audio = audioRef.current;

      if (!audio) return;

      if (audio.readyState < 1) {
        pendingEventRef.current = event;
        return;
      }

      applyingRemoteEventRef.current = true;

      try {
        let targetPosition = event.position;

        // Account for the time elapsed while the event was travelling.
        if (event.isPlaying && event.action !== "pause") {
          const elapsed = Math.max(
            0,
            (Date.now() - event.sentAt) / 1000
          );

          targetPosition += elapsed;
        }

        if (Number.isFinite(audio.duration)) {
          targetPosition = Math.min(
            targetPosition,
            audio.duration
          );
        }

        audio.currentTime = Math.max(0, targetPosition);

        if (event.isPlaying) {
          await audio.play();
          setIsPlaying(true);
        } else {
          audio.pause();
          setIsPlaying(false);
        }

        setCurrentTime(audio.currentTime);
        setError("");
      } catch (playbackError) {
        console.error("Remote playback failed:", playbackError);
        setError(
          "Your browser blocked automatic playback. Press Enable Audio and try again."
        );
      } finally {
        applyingRemoteEventRef.current = false;
      }
    },
    []
  );

  // Listen for playback commands from the other participant.
  useEffect(() => {
    const handlePlayback = ({
      payload,
    }: {
      payload: PlaybackEvent;
    }) => {
      if (
        !payload ||
        !["play", "pause", "seek"].includes(payload.action) ||
        !Number.isFinite(payload.position) ||
        !Number.isFinite(payload.sentAt)
      ) {
        return;
      }

      void applyRemoteEvent(payload);
    };

    channel.on(
      "broadcast",
      { event: "playback" },
      handlePlayback
    );
  }, [channel, applyRemoteEvent]);

  // Process an event that arrived before audio metadata loaded.
  function handleLoadedMetadata() {
    const audio = audioRef.current;

    if (!audio) return;

    setDuration(audio.duration || 0);

    const pendingEvent = pendingEventRef.current;

    if (pendingEvent) {
      pendingEventRef.current = null;
      void applyRemoteEvent(pendingEvent);
    }
  }

  // Send a playback event to everyone else in the room.
  async function broadcastPlayback(
    action: PlaybackEvent["action"],
    position: number,
    playing: boolean
  ) {
    const event: PlaybackEvent = {
      action,
      position,
      isPlaying: playing,
      sentAt: Date.now(),
    };

    try {
      const status = await channel.send({
        type: "broadcast",
        event: "playback",
        payload: event,
      });

      if (status !== "ok") {
        console.error("Playback broadcast failed:", status);
        setError("Unable to synchronize playback.");
      }
    } catch (broadcastError) {
      console.error("Playback broadcast error:", broadcastError);
      setError("Unable to synchronize playback.");
    }
  }

  // Play audio locally and broadcast the command.
  async function handlePlay() {
    const audio = audioRef.current;

    if (!audio) return;

    try {
      await audio.play();

      setIsPlaying(true);
      setError("");

      await broadcastPlayback(
        "play",
        audio.currentTime,
        true
      );
    } catch (playbackError) {
      console.error("Audio playback failed:", playbackError);
      setError("Unable to play audio. Check your audio file.");
    }
  }

  // Pause locally and broadcast the command.
  async function handlePause() {
    const audio = audioRef.current;

    if (!audio) return;

    audio.pause();
    setIsPlaying(false);

    await broadcastPlayback(
      "pause",
      audio.currentTime,
      false
    );
  }

  // Synchronize a seek operation.
  async function handleSeek(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const audio = audioRef.current;

    if (!audio) return;

    const position = Number(event.target.value);

    audio.currentTime = position;
    setCurrentTime(position);

    await broadcastPlayback(
      "seek",
      position,
      !audio.paused
    );
  }

  // Enable audio after an explicit user interaction.
  async function enableAudio() {
    const audio = audioRef.current;

    if (!audio) return;

    try {
      await audio.play();
      audio.pause();
      audio.currentTime = 0;

      setAudioEnabled(true);
      setError("");
    } catch (audioError) {
      console.error("Unable to enable audio:", audioError);
      setError("Your browser could not enable audio playback.");
    }
  }

  function handleVolumeChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const nextVolume = Number(event.target.value);
    setVolume(nextVolume);

    if (audioRef.current) {
      audioRef.current.volume = nextVolume;
    }
  }

  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-3xl border border-blue-400/20 bg-gradient-to-br from-[#111D33] to-[#0B1529] p-6 sm:p-8">
      <audio
        ref={audioRef}
        src={TRACK.src}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={() => {
          if (audioRef.current) {
            setCurrentTime(audioRef.current.currentTime);
          }
        }}
        onEnded={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          setError(
            "Unable to load the demo track. Check public/audio/demo-track.mp3."
          );
        }}
      />

      {/* Player heading */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-blue-300">
          <Radio size={18} />
          <span className="text-sm font-medium">
            Synchronized player
          </span>
        </div>

        <span className="rounded-full bg-green-500/10 px-3 py-1 text-xs text-green-400">
          Room connected
        </span>
      </div>

      {/* Track details */}
      <div className="mt-7 flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-blue-400/20 bg-gradient-to-br from-blue-600/30 to-cyan-500/10">
          <Music2 size={34} className="text-blue-300" />
        </div>

        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold">
            {TRACK.title}
          </h2>

          <p className="mt-1 text-sm text-slate-400">
            {TRACK.artist}
          </p>

          <p className="mt-2 text-xs text-blue-300">
            Playing together
          </p>
        </div>
      </div>

      {/* Progress */}
      <div className="mt-8">
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          onChange={handleSeek}
          disabled={!duration}
          aria-label="Track position"
          className="h-1.5 w-full cursor-pointer accent-blue-500 disabled:cursor-not-allowed"
        />

        <div className="mt-2 flex justify-between text-xs text-slate-400">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Playback controls */}
      <div className="mt-6 flex items-center justify-center gap-6">
        <button
          onClick={() => {
            if (isPlaying) {
              void handlePause();
            } else {
              void handlePlay();
            }
          }}
          aria-label={isPlaying ? "Pause track" : "Play track"}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg shadow-blue-600/20 transition hover:scale-105 hover:bg-blue-500"
        >
          {isPlaying ? (
            <Pause size={25} fill="currentColor" />
          ) : (
            <Play size={25} fill="currentColor" />
          )}
        </button>
      </div>

      {/* Volume */}
      <div className="mt-7 flex items-center justify-center gap-3">
        <Volume2 size={18} className="text-slate-400" />

        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={handleVolumeChange}
          aria-label="Volume"
          className="w-32 accent-blue-500"
        />
      </div>

      {/* Audio permission */}
      {!audioEnabled && (
        <button
          onClick={() => void enableAudio()}
          className="mt-6 w-full rounded-xl border border-blue-400/20 bg-blue-500/10 px-4 py-3 text-sm font-medium text-blue-300 hover:bg-blue-500/20"
        >
          Enable audio on this device
        </button>
      )}

      {error && (
        <p role="alert" className="mt-5 text-center text-sm text-red-400">
          {error}
        </p>
      )}

      <p className="mt-5 text-center text-xs text-slate-500">
        Playback commands are synchronized with everyone in this room.
      </p>
    </section>
  );
}

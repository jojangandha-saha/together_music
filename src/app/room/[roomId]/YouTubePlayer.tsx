
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import YouTube, { type YouTubeProps } from "react-youtube";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Play, Pause, Radio } from "lucide-react";

interface YouTubePlayerProps {
  channel: RealtimeChannel;
  videoId: string | null;
  title: string;
}
interface PlaybackEvent {
  action: "play" | "pause" | "seek";
  position: number;
  isPlaying: boolean;
  sentAt: number;
}

interface PlayerAPI {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
}


function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";

  const minutes = Math.floor(seconds / 60);
  const remaining = Math.floor(seconds % 60);

  return `${minutes}:${String(remaining).padStart(2, "0")}`;
}

export default function YouTubePlayer({
  channel,
  videoId,
  title,
}: YouTubePlayerProps) {
  const playerRef = useRef<PlayerAPI | null>(null);
  const pendingEventRef = useRef<PlaybackEvent | null>(null);
  const applyingRemoteRef = useRef(false);
  const remoteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [ready, setReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState("");

  const applyRemoteEvent = useCallback(
    (event: PlaybackEvent) => {
      const player = playerRef.current;

      if (!player || !ready) {
        pendingEventRef.current = event;
        return;
      }

      applyingRemoteRef.current = true;

      if (remoteTimeoutRef.current) {
        clearTimeout(remoteTimeoutRef.current);
      }

      let targetPosition = event.position;

      if (event.isPlaying && event.action !== "pause") {
        const elapsed = Math.max(0, (Date.now() - event.sentAt) / 1000);
        targetPosition += elapsed;
      }

      if (duration > 0) {
        targetPosition = Math.min(targetPosition, duration);
      }

      player.seekTo(Math.max(0, targetPosition), true);

      if (event.isPlaying) {
        player.playVideo();
        setIsPlaying(true);
      } else {
        player.pauseVideo();
        setIsPlaying(false);
      }

      setCurrentTime(targetPosition);

      remoteTimeoutRef.current = setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 1000);
    },
    [ready, duration]
  );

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

      applyRemoteEvent(payload);
    };

    channel.on("broadcast", { event: "youtube-playback" }, handlePlayback);
  }, [channel, applyRemoteEvent]);

  useEffect(() => {
    if (!ready || !pendingEventRef.current) return;

    const event = pendingEventRef.current;
    pendingEventRef.current = null;
    applyRemoteEvent(event);
  }, [ready, applyRemoteEvent]);

  useEffect(() => {
    return () => {
      if (remoteTimeoutRef.current) {
        clearTimeout(remoteTimeoutRef.current);
      }
    };
  }, []);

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
        event: "youtube-playback",
        payload: event,
      });

      if (status !== "ok") {
        setError("Unable to synchronize playback.");
      }
    } catch (err) {
      console.error("YouTube broadcast failed:", err);
      setError("Unable to synchronize playback.");
    }
  }

  async function handlePlayPause() {
    const player = playerRef.current;
    if (!player || !ready) return;

    const currentlyPlaying = player.getPlayerState() === 1;
    const position = player.getCurrentTime();

    if (currentlyPlaying) {
      player.pauseVideo();
      setIsPlaying(false);

      await broadcastPlayback("pause", position, false);
    } else {
      player.playVideo();
      setIsPlaying(true);

      await broadcastPlayback("play", position, true);
    }
  }

  async function handleSeek(value: number) {
    const player = playerRef.current;
    if (!player || !ready) return;

    const playing = player.getPlayerState() === 1;

    player.seekTo(value, true);
    setCurrentTime(value);

    await broadcastPlayback("seek", value, playing);
  }

  const onReady: YouTubeProps["onReady"] = (event) => {
    playerRef.current = event.target;
    setReady(true);
    setDuration(event.target.getDuration());

    setError("");
  };

  const onStateChange: YouTubeProps["onStateChange"] = (event) => {
    const state = event.data;

    setIsPlaying(state === 1);

    if (state === 1 || state === 2 || state === 0) {
      setCurrentTime(event.target.getCurrentTime());
    }

    if (state === 0) {
      setIsPlaying(false);
    }
  };

  const onError: YouTubeProps["onError"] = (event) => {
    console.error("YouTube error:", event.data);
    setError(`YouTube player error: ${event.data}`);
  };

  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-3xl border border-blue-400/20 bg-gradient-to-br from-[#111D33] to-[#0B1529] p-6 sm:p-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-blue-300">
          <Radio size={18} />
         <span className="text-sm font-medium">
  {title || "Together YouTube Player"}
</span>
        </div>

        <span className="rounded-full bg-green-500/10 px-3 py-1 text-xs text-green-400">
          {ready ? "Player ready" : "Connecting"}
        </span>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl">
       {videoId ? (
  <YouTube
    videoId={videoId}
    onReady={onReady}
    onStateChange={onStateChange}
    onError={onError}
    opts={{
      width: "100%",
      height: "360",
      playerVars: {
        playsinline: 1,
        controls: 1,
        rel: 0,
      },
    }}
    className="w-full"
    iframeClassName="aspect-video w-full"
  />
) : (
  <div className="flex aspect-video items-center justify-center rounded-xl bg-[#080F20] text-slate-400">
    Search and select a song to start listening.
  </div>
)}
      </div>

      <div className="mt-6">
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={1}
          value={Math.min(currentTime, duration || 0)}
          onChange={(event) => void handleSeek(Number(event.target.value))}
          disabled={!ready || !duration}
          aria-label="Video position"
          className="h-1.5 w-full cursor-pointer accent-blue-500"
        />

        <div className="mt-2 flex justify-between text-xs text-slate-400">
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <div className="mt-5 flex justify-center">
        <button
          onClick={() => void handlePlayPause()}
          disabled={!ready}
          aria-label={isPlaying ? "Pause video" : "Play video"}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white transition hover:bg-blue-500 disabled:opacity-50"
        >
          {isPlaying ? (
            <Pause size={25} fill="currentColor" />
          ) : (
            <Play size={25} fill="currentColor" />
          )}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-center text-sm text-red-400">
          {error}
        </p>
      )}

      <p className="mt-5 text-center text-xs text-slate-500">
        Playback commands synchronize with participants in this room.
      </p>
    </section>
  );
}

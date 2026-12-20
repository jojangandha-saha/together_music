
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import YouTubePlayer from "./YouTubePlayer";
import YouTubeSearch, { type YouTubeVideo } from "./YouTubeSearch";
import Link from "next/link";

import {
  Headphones,
  Copy,
  Users,
  Radio,
  ArrowLeft,
  Sparkles,
  Plus,
  Loader2,
  Wifi,
} from "lucide-react";

import { supabase } from "@/lib/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";

interface RoomClientProps {
  roomId: string;
}

interface Participant {
  participantKey: string;
  displayName: string;
  participantId: string;
}

interface JoinRoomResponse {
  room_id: string;
  participant_id: string;
  display_name: string;
  participant_count: number;
}

interface PresencePayload {
  participantKey: string;
  displayName: string;
  participantId: string;
}

type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "subscribed";

export default function RoomClient({ roomId }: RoomClientProps) {
  const normalizedRoomId =
    typeof roomId === "string" ? roomId.trim().toUpperCase() : "";

  const [displayName, setDisplayName] = useState("");
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>("disconnected");

  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  const [currentParticipantKey, setCurrentParticipantKey] =
    useState<string | null>(null);

  const [roomChannel, setRoomChannel] =
    useState<RealtimeChannel | null>(null);

  const [selectedVideo, setSelectedVideo] =
    useState<YouTubeVideo | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const participantKeyRef = useRef<string | null>(null);
  const registeredRef = useRef(false);
  const mountedRef = useRef(true);

  // Each browser tab gets its own participant identity.
  // Reloading the same tab preserves that identity.
  const getParticipantKey = useCallback((): string => {
    let key = sessionStorage.getItem("together_participant_id");

    if (!key) {
      key = crypto.randomUUID();
      sessionStorage.setItem("together_participant_id", key);
    }

    return key;
  }, []);

  // Update the online participants from Supabase Presence.
  const updateParticipants = useCallback(
    (channel: RealtimeChannel) => {
      const presenceState =
        channel.presenceState<PresencePayload>();

      const onlineParticipants = Object.values(presenceState)
        .flat()
        .map((entry) => ({
          participantKey: entry.participantKey,
          displayName: entry.displayName,
          participantId: entry.participantId,
        }));

      if (mountedRef.current) {
        setParticipants(onlineParticipants);
      }
    },
    []
  );

  // Clean up the Realtime channel and database membership.
  const cleanupRoom = useCallback(async () => {
    const channel = channelRef.current;
    const participantKey = participantKeyRef.current;

    channelRef.current = null;

    if (channel) {
      try {
        await supabase.removeChannel(channel);
      } catch (error) {
        console.error("Channel cleanup failed:", error);
      }
    }

    if (participantKey && registeredRef.current) {
      try {
        const { error } = await supabase.rpc("leave_room", {
          p_room_code: normalizedRoomId,
          p_participant_key: participantKey,
        });

        if (error) {
          console.error("Leave room RPC failed:", error);
        }
      } catch (error) {
        console.error("Leave room failed:", error);
      }
    }

    registeredRef.current = false;
    participantKeyRef.current = null;

    if (mountedRef.current) {
      setJoined(false);
      setRoomChannel(null);
      setParticipants([]);
      setCurrentParticipantKey(null);
      setSelectedVideo(null);
      setConnectionStatus("disconnected");
    }
  }, [normalizedRoomId]);

  // Join the listening room.
  async function joinRoom() {
    const name = displayName.trim();

    if (!normalizedRoomId) {
      setMessage("Room code is missing. Please check the room URL.");
      return;
    }

    if (!name) {
      setMessage("Please enter your name.");
      return;
    }

    if (name.length > 30) {
      setMessage("Your name must be 30 characters or fewer.");
      return;
    }

    if (joining || channelRef.current) {
      return;
    }

    setJoining(true);
    setMessage("");
    setConnectionStatus("connecting");

    try {
      const participantKey = getParticipantKey();

      console.log("Joining room:", {
        roomCode: normalizedRoomId,
        participantKey,
        displayName: name,
      });

      // Step 1: Register participant in PostgreSQL.
      const { data, error } = await supabase.rpc("join_room", {
        p_room_code: normalizedRoomId,
        p_participant_key: participantKey,
        p_display_name: name,
      });

      if (error) {
        console.error("Join room RPC failed:", {
          message: error.message,
          code: error.code,
          details: error.details,
          hint: error.hint,
        });

        throw new Error(error.message);
      }

      const result = data?.[0] as JoinRoomResponse | undefined;

      if (!result?.room_id || !result?.participant_id) {
        throw new Error("Invalid room response from server.");
      }

      // Record successful database registration.
      participantKeyRef.current = participantKey;
      registeredRef.current = true;

      setCurrentParticipantKey(participantKey);

      // Step 2: Create the room's Realtime channel.
      const channel = supabase.channel(
        `room:${result.room_id}`,
        {
          config: {
            presence: {
              key: participantKey,
            },
          },
        }
      );

      channelRef.current = channel;

      // Step 3: Listen for Presence changes.
      channel
        .on("presence", { event: "sync" }, () => {
          updateParticipants(channel);
        })
        .on("presence", { event: "join" }, () => {
          updateParticipants(channel);
        })
        .on("presence", { event: "leave" }, () => {
          updateParticipants(channel);
        });

      // Step 4: Subscribe to Realtime.
      channel.subscribe(async (status, err) => {
        console.log("Realtime channel status:", status);

        if (status === "SUBSCRIBED") {
          try {
            const trackStatus = await channel.track({
              participantKey,
              displayName: name,
              participantId: result.participant_id,
            });

            if (trackStatus !== "ok") {
              throw new Error(
                `Presence tracking failed: ${trackStatus}`
              );
            }

            if (!mountedRef.current) {
              return;
            }

            updateParticipants(channel);
            setRoomChannel(channel);
            setConnectionStatus("subscribed");
            setJoined(true);
            setMessage("");
          } catch (error) {
            console.error("Presence tracking error:", error);

            await cleanupRoom();

            if (mountedRef.current) {
              setMessage(
                "Unable to establish your online presence. Please try again."
              );
            }
          }
        }

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          console.error("Realtime connection failed:", err);

          await cleanupRoom();

          if (mountedRef.current) {
            setMessage(
              "Unable to connect to the listening room. Please try again."
            );
          }
        }
      });
    } catch (error: unknown) {
      console.error("Join room failed:", error);

      await cleanupRoom();

      if (mountedRef.current) {
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to join room. Please try again."
        );
      }
    } finally {
      if (mountedRef.current) {
        setJoining(false);
      }
    }
  }

  // Listen for video selections from other participants.
  useEffect(() => {
    if (!roomChannel) return;

    const handleVideoSelection = ({
      payload,
    }: {
      payload: YouTubeVideo;
    }) => {
      if (
        !payload ||
        typeof payload.videoId !== "string" ||
        typeof payload.title !== "string" ||
        typeof payload.channelTitle !== "string" ||
        typeof payload.thumbnail !== "string"
      ) {
        console.error("Invalid video selection received:", payload);
        return;
      }

      console.log("Received selected YouTube video:", payload);

      setSelectedVideo(payload);
    };

    roomChannel.on(
      "broadcast",
      { event: "youtube-video-selected" },
      handleVideoSelection
    );
  }, [roomChannel]);

  // Broadcast the selected video to everyone in the room.
  async function handleSelectVideo(video: YouTubeVideo) {
    if (!roomChannel) {
      setMessage("You are not connected to the listening room.");
      return;
    }

    setMessage("");

    try {
      const { error } = await roomChannel.send({
        type: "broadcast",
        event: "youtube-video-selected",
        payload: video,
      });

      if (error) {
        console.error("Video selection broadcast failed:", error);
        setMessage("Unable to share the selected video.");
        return;
      }

      // Update the current participant's player.
      setSelectedVideo(video);

      console.log("Selected YouTube video:", video);
    } catch (error) {
      console.error("Video selection error:", error);
      setMessage("Unable to share the selected video.");
    }
  }

  // Component lifecycle and cleanup.
  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;

      const channel = channelRef.current;
      const participantKey = participantKeyRef.current;

      channelRef.current = null;

      if (channel) {
        void supabase.removeChannel(channel);
      }

      if (participantKey && registeredRef.current) {
        void supabase.rpc("leave_room", {
          p_room_code: normalizedRoomId,
          p_participant_key: participantKey,
        });

        registeredRef.current = false;
      }
    };
  }, [normalizedRoomId]);

  // Copy invitation link.
  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(
        window.location.href
      );

      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (error) {
      console.error("Copy link failed:", error);
      setMessage("Unable to copy invitation link.");
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080F20] text-white">

      {/* Background */}
      <div className="pointer-events-none absolute -left-40 top-20 h-96 w-96 rounded-full bg-blue-600/10 blur-[120px]" />
      <div className="pointer-events-none absolute -right-40 top-80 h-96 w-96 rounded-full bg-sky-500/10 blur-[120px]" />

      {/* Navigation */}
      <nav className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2.5">
            <Headphones size={23} />
          </div>

          <span className="text-xl font-bold">
            together<span className="text-blue-400">.</span>
          </span>
        </Link>

        <div className="flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-4 py-2 text-sm text-blue-300">
          <span
            className={`h-2 w-2 rounded-full ${
              connectionStatus === "subscribed"
                ? "bg-green-400"
                : connectionStatus === "connecting"
                  ? "bg-yellow-400"
                  : "bg-slate-500"
            }`}
          />

          {joined
            ? "Connected"
            : connectionStatus === "connecting"
              ? "Connecting..."
              : "Listening room"}
        </div>
      </nav>

      <section className="relative z-10 mx-auto max-w-5xl px-6 pb-20 pt-12 sm:pt-20">

        {/* Heading */}
        <div className="text-center">
          <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl border border-blue-400/20 bg-blue-500/10">
            <Headphones size={38} className="text-blue-400" />
          </div>

          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-500/10 px-4 py-2 text-sm text-blue-300">
            <Sparkles size={15} />
            Your private listening space
          </div>

          <h1 className="text-4xl font-bold sm:text-6xl">
            Music sounds better
            <br />
            <span className="bg-gradient-to-r from-blue-400 via-sky-300 to-cyan-400 bg-clip-text text-transparent">
              together.
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-lg text-slate-400">
            Invite someone and enjoy your favourite music
            together, from anywhere.
          </p>
        </div>

        {/* Room cards */}
        <div className="mx-auto mt-14 grid max-w-3xl gap-5 md:grid-cols-2">

          {/* Invitation card */}
          <div className="rounded-3xl border border-blue-400/20 bg-gradient-to-br from-blue-500/10 to-[#101B32] p-7">
            <div className="flex items-center justify-between">
              <Radio className="text-blue-400" size={28} />

              <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs text-blue-300">
                Private room
              </span>
            </div>

            <p className="mt-8 text-sm text-slate-400">
              YOUR ROOM CODE
            </p>

            <h2 className="mt-3 break-all text-3xl font-bold tracking-widest text-blue-300">
              {normalizedRoomId || "Room unavailable"}
            </h2>

            <button
              onClick={copyInviteLink}
              disabled={!normalizedRoomId}
              className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3.5 font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Copy size={18} />
              {copied ? "Link copied!" : "Copy invitation link"}
            </button>
          </div>

          {/* Participants card */}
          <div className="rounded-3xl border border-white/10 bg-[#111D33]/80 p-7">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                Listening together
              </h2>

              <Users className="text-blue-400" />
            </div>

            <p className="mt-2 text-sm text-slate-400">
              {participants.length}/2 participants online
            </p>

            <div className="mt-6 space-y-3">
              {participants.map((participant) => (
                <div
                  key={participant.participantKey}
                  className="flex items-center gap-3 rounded-2xl border border-blue-400/20 bg-blue-500/10 p-4"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-600/30 text-blue-300">
                    <Headphones size={20} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {participant.displayName}
                      {currentParticipantKey === participant.participantKey
                        ? " (You)"
                        : ""}
                    </p>

                    <p className="text-xs text-slate-400">
                      Listening room participant
                    </p>
                  </div>

                  <span className="h-2.5 w-2.5 rounded-full bg-green-400" />
                </div>
              ))}

              {participants.length < 2 && (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-white/15 p-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-700/60 text-slate-400">
                    <Plus size={20} />
                  </div>

                  <div>
                    <p className="font-semibold text-slate-300">
                      Waiting for friend
                    </p>

                    <p className="text-xs text-slate-500">
                      Share your invitation link
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Join form */}
        {!joined && (
          <div className="mx-auto mt-6 max-w-3xl rounded-3xl border border-white/10 bg-[#111D33]/80 p-7">
            <h2 className="text-xl font-semibold">
              Join your listening room
            </h2>

            <p className="mt-2 text-sm text-slate-400">
              Enter a display name to join this session.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void joinRoom();
              }}
              className="mt-5 flex flex-col gap-3 sm:flex-row"
            >
              <input
                value={displayName}
                onChange={(event) =>
                  setDisplayName(event.target.value)
                }
                maxLength={30}
                placeholder="Your name"
                disabled={joining || !normalizedRoomId}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080F20] px-4 py-3 outline-none focus:border-blue-500 disabled:opacity-50"
              />

              <button
                type="submit"
                disabled={joining || !normalizedRoomId}
                className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 font-semibold hover:bg-blue-500 disabled:opacity-50"
              >
                {joining ? (
                  <Loader2 className="animate-spin" size={18} />
                ) : (
                  <Users size={18} />
                )}

                {joining ? "Joining..." : "Join room"}
              </button>
            </form>

            {message && (
              <p
                role="alert"
                className="mt-4 text-sm text-red-400"
              >
                {message}
              </p>
            )}
          </div>
        )}

        {/* Connected state */}
        {joined && (
          <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-green-500/20 bg-green-500/5 p-5 text-center">
            <div className="flex items-center justify-center gap-2 text-green-400">
              <Wifi size={19} />
              Successfully connected to your listening room!
            </div>
          </div>
        )}

        {/* YouTube music search and player */}
        {joined && roomChannel && (
          <>
            <YouTubeSearch onSelect={handleSelectVideo} />

            <YouTubePlayer
              channel={roomChannel}
              videoId={selectedVideo?.videoId ?? null}
              title={selectedVideo?.title ?? ""}
            />
          </>
        )}

        {/* Selection / room messages */}
        {message && joined && (
          <p
            role="alert"
            className="mx-auto mt-4 max-w-3xl text-center text-sm text-red-400"
          >
            {message}
          </p>
        )}

        {/* Back to home */}
        <div className="mt-10 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-blue-400"
          >
            <ArrowLeft size={16} />
            Back to home
          </Link>
        </div>
      </section>

      <footer className="border-t border-white/5 px-6 py-6 text-center text-xs text-slate-500">
        Made for music, connection and the moments in between.
      </footer>
    </main>
  );
}

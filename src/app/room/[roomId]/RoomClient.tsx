
"use client";

import { useEffect, useRef, useState } from "react";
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
  Music2,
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

export default function RoomClient({ roomId }: RoomClientProps) {
  const normalizedRoomId =
    typeof roomId === "string" ? roomId.trim().toUpperCase() : "";

  const [displayName, setDisplayName] = useState("");
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [currentParticipantKey, setCurrentParticipantKey] =
    useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const participantKeyRef = useRef<string | null>(null);

  // Retrieve or create a persistent browser participant ID.
  function getParticipantKey(): string {
    let key = localStorage.getItem("together_participant_id");

    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem("together_participant_id", key);
    }

    return key;
  }

  // Convert Supabase Presence state into our participant list.
  function updateParticipants(channel: RealtimeChannel) {
    const presenceState = channel.presenceState<PresencePayload>();

    const onlineParticipants = Object.values(presenceState)
      .flat()
      .map((entry) => ({
        participantKey: entry.participantKey,
        displayName: entry.displayName,
        participantId: entry.participantId,
      }));

    setParticipants(onlineParticipants);
  }

  // Join the room through PostgreSQL and connect to Realtime.
  async function joinRoom() {
    const name = displayName.trim();

    if (!normalizedRoomId) {
      setMessage("Room code is missing. Please check the room URL.");
      return;
    }

    if (!name) {
      setMessage("Please enter your name to join the room.");
      return;
    }

    if (name.length > 30) {
      setMessage("Your name must be 30 characters or fewer.");
      return;
    }

    if (channelRef.current) {
      setMessage("You are already connecting to a room.");
      return;
    }

    setJoining(true);
    setMessage("");

    try {
      const participantKey = getParticipantKey();

      participantKeyRef.current = participantKey;
      setCurrentParticipantKey(participantKey);

      console.log("Joining room with:", {
        roomCode: normalizedRoomId,
        participantKey,
        displayName: name,
      });

      // Step 1: Register participant in Supabase.
      const { data, error } = await supabase.rpc("join_room", {
        p_room_code: normalizedRoomId,
        p_participant_key: participantKey,
        p_display_name: name,
      });

      if (error) {
        console.error("Supabase RPC error:", {
          message: error.message,
          code: error.code,
          details: error.details,
          hint: error.hint,
        });

        throw new Error(error.message);
      }

      console.log("Join room response:", data);

      const result = data?.[0] as JoinRoomResponse | undefined;

      if (!result?.room_id || !result?.participant_id) {
        throw new Error("Unable to retrieve room information.");
      }

      // Step 2: Create a realtime channel for this room.
      const channel = supabase.channel(`room:${result.room_id}`, {
        config: {
          presence: {
            key: participantKey,
          },
        },
      });

      channelRef.current = channel;

      // Step 3: Listen for participant presence changes.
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

      // Step 4: Subscribe to the channel.
      channel.subscribe(async (status, err) => {
        console.log("Realtime status:", status);

        if (status === "SUBSCRIBED") {
          setConnectionStatus("subscribed");

          try {
            const trackStatus = await channel.track({
              participantKey,
              displayName: name,
              participantId: result.participant_id,
            });

            if (trackStatus !== "ok") {
              console.error("Presence tracking failed:", trackStatus);
              setMessage("Connected, but unable to update your presence.");
              return;
            }

            updateParticipants(channel);
            setJoined(true);
            setMessage("");
          } catch (trackError) {
            console.error("Presence tracking error:", trackError);
            setMessage("Unable to update your online presence.");
          }
        }

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          console.error("Realtime subscription failed:", err);
          setConnectionStatus("disconnected");
          setMessage(
            "Unable to connect to the listening room. Please try again."
          );
        }
      });
    } catch (error: unknown) {
      console.error("Join room failed:", error);

      setConnectionStatus("disconnected");

      if (error instanceof Error) {
        setMessage(error.message);
      } else {
        setMessage("Unable to join room. Check the browser console.");
      }
    } finally {
      setJoining(false);
    }
  }

  // Leave the room when the component is unmounted.
  useEffect(() => {
    return () => {
      const channel = channelRef.current;
      const participantKey = participantKeyRef.current;

      if (channel) {
        void channel.untrack();
        void supabase.removeChannel(channel);
        channelRef.current = null;
      }

      if (participantKey && normalizedRoomId) {
        void supabase.rpc("leave_room", {
          p_room_code: normalizedRoomId,
          p_participant_key: participantKey,
        });
      }
    };
  }, [normalizedRoomId]);

  // Copy the room invitation link.
  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);

      window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch (error) {
      console.error("Copy invitation link failed:", error);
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
                : "bg-slate-500"
            }`}
          />
          {joined ? "Connected" : "Listening room"}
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
            Invite someone and enjoy your favourite music together, from
            anywhere.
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

            <p className="mt-8 text-sm text-slate-400">YOUR ROOM CODE</p>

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
              <h2 className="text-lg font-semibold">Listening together</h2>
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
                onChange={(event) => setDisplayName(event.target.value)}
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
              <p role="alert" className="mt-4 text-sm text-red-400">
                {message}
              </p>
            )}
          </div>
        )}

        {/* Successfully connected */}
        {joined && (
          <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-green-500/20 bg-green-500/5 p-5 text-center">
            <div className="flex items-center justify-center gap-2 text-green-400">
              <Wifi size={19} />
              Successfully connected to your listening room!
            </div>
          </div>
        )}

        {/* Player preview */}
        <div className="mx-auto mt-6 max-w-3xl rounded-3xl border border-white/10 bg-[#111D33]/60 p-7">
          <div className="flex items-center gap-4">
            <Music2 className="text-blue-400" size={28} />

            <div>
              <h3 className="font-semibold">
                Your music experience starts here
              </h3>

              <p className="mt-1 text-sm text-slate-400">
                The synchronized music player is our next milestone.
              </p>
            </div>
          </div>
        </div>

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

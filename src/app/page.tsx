
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Headphones,
  Users,
  Music2,
  Sparkles,
  Plus,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { supabase } from "@/lib/supabase/client";

export default function HomePage() {
  const router = useRouter();

  const [roomCode, setRoomCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [message, setMessage] = useState("");

  async function createRoom() {
    setLoading(true);
    setMessage("");

    try {
      const { data, error } = await supabase.rpc("create_room");

      if (error) {
        console.error("Create room error:", error);
        throw new Error(error.message);
      }

      const room = data?.[0];

      if (!room?.room_code) {
        throw new Error("No room code was returned by the server.");
      }

      router.push(`/room/${room.room_code}`);
    } catch (error) {
      console.error("Room creation failed:", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to create room."
      );
    } finally {
      setLoading(false);
    }
  }

  function joinRoom() {
    const code = roomCode.trim().toUpperCase();

    if (!code) {
      setMessage("Please enter a room code.");
      return;
    }

    setMessage("");
    setJoining(true);
    router.push(`/room/${code}`);
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080F20] text-white">
      {/* Background effects */}
      <div className="pointer-events-none absolute -left-40 top-20 h-96 w-96 rounded-full bg-blue-600/10 blur-[120px]" />
      <div className="pointer-events-none absolute -right-40 top-80 h-96 w-96 rounded-full bg-sky-500/10 blur-[120px]" />

      {/* Navigation */}
      <nav className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-600 p-2.5">
            <Headphones size={23} />
          </div>

          <span className="text-xl font-bold">
            together<span className="text-blue-400">.</span>
          </span>
        </div>

        <span className="rounded-full border border-blue-400/20 bg-blue-500/10 px-4 py-2 text-sm text-blue-300">
          Listen together, anywhere
        </span>
      </nav>

      {/* Main content */}
      <section className="relative z-10 mx-auto max-w-5xl px-6 pb-20 pt-16 sm:pt-24">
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
            Invite someone and enjoy your favourite music together,
            from anywhere.
          </p>
        </div>

        {/* Action cards */}
        <div className="mx-auto mt-14 grid max-w-3xl gap-5 md:grid-cols-2">
          {/* Create room */}
          <div className="rounded-3xl border border-blue-400/20 bg-gradient-to-br from-blue-500/10 to-[#101B32] p-7">
            <div className="flex items-center justify-between">
              <Plus size={28} className="text-blue-400" />

              <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs text-blue-300">
                Start listening
              </span>
            </div>

            <h2 className="mt-8 text-2xl font-bold">
              Create a room
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-400">
              Start a private listening session and invite your
              favourite person to join.
            </p>

            <button
              onClick={createRoom}
              disabled={loading}
              className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3.5 font-semibold transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 size={19} className="animate-spin" />
              ) : (
                <Plus size={19} />
              )}

              {loading ? "Creating room..." : "Create new room"}
            </button>
          </div>

          {/* Join room */}
          <div className="rounded-3xl border border-white/10 bg-[#111D33]/80 p-7">
            <div className="flex items-center justify-between">
              <Users size={28} className="text-blue-400" />

              <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs text-blue-300">
                Join a friend
              </span>
            </div>

            <h2 className="mt-8 text-2xl font-bold">
              Join a room
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-400">
              Have an invitation code? Enter it below to join
              your friend's listening session.
            </p>

            <input
              value={roomCode}
              onChange={(event) =>
                setRoomCode(event.target.value.toUpperCase())
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") joinRoom();
              }}
              placeholder="Enter room code"
              maxLength={8}
              className="mt-5 w-full rounded-xl border border-white/10 bg-[#080F20] px-4 py-3 uppercase tracking-widest outline-none placeholder:normal-case placeholder:tracking-normal focus:border-blue-500"
            />

            <button
              onClick={joinRoom}
              disabled={joining}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/10 px-5 py-3.5 font-semibold text-blue-300 transition hover:bg-blue-500/20 disabled:opacity-50"
            >
              {joining ? (
                <Loader2 size={19} className="animate-spin" />
              ) : (
                <ArrowRight size={19} />
              )}

              {joining ? "Opening room..." : "Join listening room"}
            </button>
          </div>
        </div>

        {message && (
          <p role="alert" className="mx-auto mt-5 max-w-3xl text-center text-sm text-red-400">
            {message}
          </p>
        )}

        {/* Feature preview */}
        <div className="mx-auto mt-8 max-w-3xl rounded-3xl border border-white/10 bg-[#111D33]/60 p-7">
          <div className="flex items-center gap-4">
            <Music2 size={28} className="text-blue-400" />

            <div>
              <h3 className="font-semibold">
                Music brings us closer
              </h3>

              <p className="mt-1 text-sm text-slate-400">
                Create a room, invite a friend and share the moment.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/5 px-6 py-6 text-center text-xs text-slate-500">
        Made for music, connection and the moments in between.
      </footer>
    </main>
  );
}


"use client";

import { useState } from "react";
import { Search, Play, Loader2 } from "lucide-react";

export interface YouTubeVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
}

interface YouTubeSearchProps {
  onSelect: (video: YouTubeVideo) => void;
}

export default function YouTubeSearch({
  onSelect,
}: YouTubeSearchProps) {
  const [query, setQuery] = useState("");
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const searchQuery = query.trim();

    if (searchQuery.length < 2) {
      setError("Enter at least 2 characters.");
      return;
    }

    setLoading(true);
    setError("");
    setVideos([]);

    try {
      const response = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(searchQuery)}`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Search failed.");
      }

      setVideos(data.videos ?? []);

      if (!data.videos?.length) {
        setError("No videos found. Try another search.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to search YouTube."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-3xl border border-blue-400/20 bg-[#111D33] p-6">
      <h2 className="text-xl font-bold text-white">
        Find your music
      </h2>

      <p className="mt-1 text-sm text-slate-400">
        Search YouTube and choose what to listen to together.
      </p>

      <form onSubmit={handleSearch} className="mt-5 flex gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-700 bg-[#080F20] px-3">
          <Search size={18} className="text-slate-400" />

          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search songs, artists..."
            className="w-full bg-transparent py-3 text-sm text-white outline-none placeholder:text-slate-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="rounded-xl bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            "Search"
          )}
        </button>
      </form>

      {error && (
        <p className="mt-4 text-sm text-red-400" role="alert">
          {error}
        </p>
      )}

      <div className="mt-5 space-y-3">
        {videos.map((video) => (
          <div
            key={video.videoId}
            className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-[#0B1529] p-3"
          >
            <img
              src={video.thumbnail}
              alt=""
              className="h-16 w-24 rounded-lg object-cover"
            />

            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 text-sm font-semibold text-white">
                {video.title}
              </h3>

              <p className="mt-1 truncate text-xs text-slate-400">
                {video.channelTitle}
              </p>
            </div>

            <button
              onClick={() => onSelect(video)}
              aria-label={`Play ${video.title}`}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-500"
            >
              <Play size={18} fill="currentColor" />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

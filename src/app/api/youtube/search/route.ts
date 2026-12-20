
import { NextRequest, NextResponse } from "next/server";

const YOUTUBE_API_URL =
  "https://www.googleapis.com/youtube/v3/search";

export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams.get("q")?.trim();

    if (!query || query.length < 2) {
      return NextResponse.json(
        { error: "Enter at least 2 characters to search." },
        { status: 400 }
      );
    }

    if (query.length > 100) {
      return NextResponse.json(
        { error: "Search query is too long." },
        { status: 400 }
      );
    }

    const apiKey = process.env.YOUTUBE_API_KEY;

    if (!apiKey) {
      console.error("YOUTUBE_API_KEY is missing.");

      return NextResponse.json(
        { error: "YouTube API is not configured." },
        { status: 500 }
      );
    }

    const params = new URLSearchParams({
      part: "snippet",
      q: query,
      type: "video",
      maxResults: "10",
      videoEmbeddable: "true",
      videoSyndicated: "true",
      safeSearch: "moderate",
      key: apiKey,
    });

    const response = await fetch(
      `${YOUTUBE_API_URL}?${params.toString()}`,
      { cache: "no-store" }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("YouTube API error:", data);

      return NextResponse.json(
        { error: "YouTube search failed. Check your API configuration." },
        { status: response.status }
      );
    }

    const videos = (data.items ?? []).map(
      (item: {
        id: { videoId?: string };
        snippet: {
          title: string;
          channelTitle: string;
          thumbnails: {
            medium?: { url: string };
            high?: { url: string };
            default?: { url: string };
          };
        };
      }) => ({
        videoId: item.id.videoId,
        title: item.snippet.title,
        channelTitle: item.snippet.channelTitle,
        thumbnail:
          item.snippet.thumbnails.medium?.url ??
          item.snippet.thumbnails.default?.url ??
          "",
      })
    ).filter((video: { videoId?: string }) => Boolean(video.videoId));

    return NextResponse.json({ videos });
  } catch (error) {
    console.error("YouTube search route error:", error);

    return NextResponse.json(
      { error: "An unexpected error occurred." },
      { status: 500 }
    );
  }
}

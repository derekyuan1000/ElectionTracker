import { createFileRoute } from "@tanstack/react-router";
import { parseHTML } from "linkedom";
import { computeTrend, seatProjection } from "@/lib/trend";
import { fetchWikipolls } from "@/lib/wikipedia";

const HEADERS = {
  "content-type": "application/json",
  "access-control-allow-origin": "*",
  // Vercel keeps the answer for an hour, so Wikipedia is asked at most about once an hour.
  "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
};

export const Route = createFileRoute("/api/projection")({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { polls, fetchedAt } = await fetchWikipolls(
            (html) =>
              parseHTML(`<html><body>${html}</body></html>`).document as unknown as Document,
            {
              headers: {
                "user-agent": "ElectionTracker/1.0 (https://electiontracker.derekyuan.co.uk)",
              },
            },
          );
          if (polls.length < 10) throw new Error(`Only ${polls.length} polls parsed`);
          const shares = Object.fromEntries(
            computeTrend(undefined, polls).map((t) => [t.partyId, t.pct]),
          );
          return new Response(
            JSON.stringify({
              updated: fetchedAt,
              polls: polls.length,
              shares,
              seats: seatProjection(undefined, polls),
            }),
            { headers: HEADERS },
          );
        } catch (error) {
          console.error(error);
          return new Response(JSON.stringify({ error: "Polls unavailable" }), {
            status: 502,
            headers: { ...HEADERS, "cache-control": "no-store" },
          });
        }
      },
    },
  },
});

import { useEffect, useRef } from "react";
import { track } from "@/lib/productAnalytics";

const SETTLE_MS = 1500;

/**
 * Report a search once the person has stopped typing and its results are in.
 * Changing filters under the same words doesn't count as a new search.
 */
export function useSearchTracking(
  page: "chefs" | "dishes",
  query: string,
  results: number,
  loading: boolean,
) {
  const lastSent = useRef("");
  const words = query.trim().slice(0, 100);

  useEffect(() => {
    if (words.length < 2) {
      lastSent.current = "";
      return;
    }
    if (loading || words === lastSent.current) return;
    const timer = setTimeout(() => {
      lastSent.current = words;
      track("search_performed", { query: words, results, page });
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [page, words, results, loading]);
}

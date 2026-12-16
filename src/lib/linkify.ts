/**
 * Split chat text into plain runs and links, so a shared map pin or URL can be
 * opened with a tap. Kept in step with meal-host-frontend/src/lib/linkify.ts.
 *
 * Recognised:
 *  - http(s):// URLs and bare www. addresses
 *  - raw coordinates such as "31.5204, 74.3587" (opened in Google Maps)
 */
export type TextPart = { type: "text"; text: string } | { type: "link"; text: string; href: string };

const PATTERN =
  /(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+)|(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/gi;

// Punctuation that usually ends a sentence rather than the link itself.
const TRAILING = /[.,!?;:)\]'"]+$/;

export function linkify(input: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of input.matchAll(PATTERN)) {
    const start = match.index ?? 0;
    let text = match[0];
    let href: string;
    if (match[1]) {
      const trail = text.match(TRAILING);
      if (trail) text = text.slice(0, -trail[0].length);
      href = /^https?:\/\//i.test(text) ? text : `https://${text}`;
    } else {
      const lat = Number(match[2]);
      const lng = Number(match[3]);
      if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
      href = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
    }
    if (start > last) parts.push({ type: "text", text: input.slice(last, start) });
    parts.push({ type: "link", text, href });
    last = start + text.length;
  }
  if (last < input.length) parts.push({ type: "text", text: input.slice(last) });
  return parts;
}

/** A resource is either an uploaded file ("storage:…") or a link to another website. */
export const isLinkResource = (fileUrl: string) => /^https?:\/\//i.test(fileUrl);

/** "www.example.com" → "example.com", shown beside link resources. */
export const linkHost = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

/** Clean up a pasted web address (adds https:// when missing). Null if it isn't a normal web link. */
export function cleanLink(raw: string): string | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+\.[^/]+:\d+/.test(s) ? s : `https://${s}`);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || !/\.[a-z0-9-]{2,}$/i.test(u.hostname)) return null;
    return u.toString();
  } catch { return null; }
}

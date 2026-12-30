/* Removes secrets before anything is written down. Addresses of video files often carry a key that unlocks the video. */

const LONG = 24;

function cleanPart(part: string): string {
  // Settings inside a path, such as "token=abc", keep their name and lose their value.
  let out = part.replace(/=[^;~&,]*/g, "=…");
  // One long value made of mixed letters and digits, with no file ending: almost certainly a token.
  if (out.length >= 32 && !/\.\w{2,5}$/.test(out) && /[a-z]/.test(out) && /[A-Z]/.test(out) && /\d/.test(out)) return out.slice(0, 4) + "…";
  // Long unbroken runs inside a name. The first four characters stay, so that two notes can still be matched.
  out = out.replace(/[A-Za-z0-9+]{24,}/g, (run) => (/\d/.test(run) && /[A-Za-z]/.test(run) ? run.slice(0, 4) + "…" : run));
  return out;
}

/** An address without its query, fragment, user name, password or token-like parts. */
export function cleanUrl(url: string): string {
  const scheme = /^(data|blob):/i.exec(url);
  if (scheme) return scheme[0].toLowerCase() + "…";
  const [, origin = "", path = ""] = /^((?:[a-z][\w+.-]*:)?\/\/[^/?#]*)?([^?#]*)/i.exec(url) ?? [];
  return origin.replace(/\/\/.*@/, "//") + path.split("/").map((p) => (p.length >= LONG || p.includes("=") ? cleanPart(p) : p)).join("/");
}

/** Text from a browser or player, with any address in it cleaned, and a sensible length. */
export function cleanText(text: unknown): string {
  return String(text).replace(/\b(?:[a-z][\w+.-]*:\/\/|data:|blob:)[^\s"'<>]+/gi, cleanUrl).slice(0, 200);
}

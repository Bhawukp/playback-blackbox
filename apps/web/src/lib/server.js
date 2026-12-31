/* Talks to a Black Box server. Every project has its own, so the address always comes from the developer. */

const MOST_BYTES = 2_000_000; // the server accepts 1 MB
const NO_ANSWER = "The server didn’t answer. Check the address and your connection.";

/** Makes "my-server.workers.dev/" into "https://my-server.workers.dev". Gives null if it can't be a server address. */
export function tidyAddress(text) {
  const typed = text.trim();
  if (/\s/.test(typed)) return null; // Chrome would make an address of it anyway
  const local = /^(localhost|127\.0\.0\.1)(:|\/|$)/.test(typed);
  try {
    const url = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : `${local ? "http" : "https"}://${typed}`);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || !/[.:]|^localhost$/.test(url.hostname)) return null;
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/** For the owner of the server. Throws an error whose message can be shown. */
export async function ask({ server, key }, path, method = "GET") {
  let answer;
  let data;
  try {
    answer = await fetch(`${server}/v1/${path}`, { method, credentials: "omit", referrerPolicy: "no-referrer", headers: { Authorization: `Bearer ${key}` } });
    data = await answer.json();
  } catch {
    throw new Error(answer ? "This address answers, but it isn’t a Black Box server." : NO_ANSWER);
  }
  if (answer.ok) return data;
  if (answer.status === 401) throw Object.assign(new Error("This isn’t the admin key of this server. The admin key starts with “admin_”."), { wrongKey: true });
  throw Object.assign(new Error(typeof data?.error === "string" ? data.error.slice(0, 200) : "The server couldn’t do that."), { status: answer.status });
}

export const reportAddress = (server, share) => `${server}/v1/reports/${share}`;

/** What comes after # is never sent to the website's host. Only the reader's browser sees which report it is. */
export const reportLink = (address) => `/r#from=${encodeURIComponent(address)}`;

/** The address of a report from a link, or null. Links come from anyone, so this accepts nothing but reports. */
export function addressFromLink(hash) {
  const address = tidyAddress(new URLSearchParams(hash.slice(1)).get("from") ?? "");
  return address && /\/v1\/reports\/[\w-]+$/.test(address) ? address : null;
}

/** Gives the report as a file. Stops as soon as it is too big, whatever the server says about its size. */
export async function fetchReport(address) {
  let answer;
  const parts = [];
  try {
    answer = await fetch(address, { credentials: "omit", referrerPolicy: "no-referrer" });
    if (answer.ok) {
      let size = 0;
      const reader = answer.body.getReader();
      for (let part; !(part = await reader.read()).done; ) {
        size += part.value.byteLength;
        if (size > MOST_BYTES) {
          reader.cancel().catch(() => {});
          break;
        }
        parts.push(part.value);
      }
      if (size <= MOST_BYTES) return new Blob(parts);
    }
  } catch {
    throw new Error("The report couldn’t be loaded. Check your connection and try again.");
  }
  if (answer.ok) throw new Error("This file is too big to be a Black Box report.");
  if (answer.status === 404) throw new Error("This report doesn’t exist any more. Reports are deleted after 14 days, unless the server’s owner chose another time.");
  throw new Error("The server couldn’t give this report. Try again later.");
}

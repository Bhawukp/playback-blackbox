import { diagnose, tellStory } from "diagnose";
import { answer, plain, setup } from "../r/words";

/** Reads one report and keeps only what the inbox shows. */
export function summarise({ header, notes }) {
  const story = tellStory(notes);
  const diagnosis = diagnose(notes, story);
  const { title } = answer(story, diagnosis);
  const facts = Object.fromEntries(setup(header));
  return {
    title,
    // "It froze" and "it stopped" can have the same cause, and then they are the same problem.
    cause: diagnosis.cause?.because ?? title,
    trouble: story.trouble,
    place: folder(diagnosis.cause?.urls?.[0]),
    device: facts.Browser || facts.Device || "Unknown device",
    said: plain(header.trigger.note, 200),
    how: { error: "Sent by itself after an error", freeze: "Sent by itself after a long freeze" }[header.trigger.type] ?? "Reported by the viewer",
  };
}

/** Pieces of the same film are in the same folder, so the name of the piece is left out. So are long numbers, which often change per viewer. */
function folder(url) {
  const text = plain(url, 300).replace(/\d{7,}/g, "…");
  const end = text.lastIndexOf("/");
  return end > 8 ? text.slice(0, end + 1) : text;
}

/** Puts reports with the same cause in the same place together. The newest report comes first, and so does its group. */
export function group(reports) {
  const groups = new Map();
  for (const report of [...reports].sort((a, b) => b.at - a.at)) {
    const id = `${report.cause}\n${report.place}`;
    if (!groups.has(id)) groups.set(id, { id, title: report.title, place: report.place, trouble: report.trouble, reports: [] });
    groups.get(id).reports.push(report);
  }
  return [...groups.values()];
}

const STEPS = [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000]];
const words = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function ago(at, now) {
  const [unit, size] = STEPS.find(([, ms]) => now - at >= ms) ?? [];
  return unit ? words.format(-Math.floor((now - at) / size), unit) : "just now";
}

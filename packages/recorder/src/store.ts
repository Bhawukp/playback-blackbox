/* Keeps notes on the viewer's device through a reload or a crash, in the browser's own database (IndexedDB).
   If the browser refuses, for example in a private window, recording carries on in memory only. */
import { KEEP_MS, type Line } from "./memory.ts";

const DAY = 86_400_000;
let opening: Promise<IDBDatabase> | undefined;

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    request.onsuccess = () => ok(request.result);
    request.onerror = () => no(request.error);
  });

function open(): Promise<IDBDatabase> {
  return (opening ??= (async () => {
    const request = indexedDB.open("playback-blackbox", 1);
    request.onupgradeneeded = () => {
      for (const name of ["notes", "reports"]) request.result.createObjectStore(name).createIndex("at", "at");
    };
    const db = await done(request);
    // Lets a newer version of the package upgrade the database from another tab.
    db.onversionchange = () => {
      db.close();
      opening = undefined;
    };
    // Tidy up what other tabs and earlier visits left behind.
    const both = db.transaction(["notes", "reports"], "readwrite");
    for (const [name, age] of [["notes", KEEP_MS], ["reports", DAY]] as const) {
      const cursor = both.objectStore(name).index("at").openCursor(IDBKeyRange.upperBound(Date.now() - age));
      cursor.onsuccess = () => {
        cursor.result?.delete();
        cursor.result?.continue();
      };
    }
    return db;
  })());
}

const store = async (name: string, mode: IDBTransactionMode) => (await open()).transaction(name, mode).objectStore(name);
/** All parts of one recording. Its key is [recording, part number]. */
const range = (id: string) => IDBKeyRange.bound([id, 0], [id, Infinity]);

export async function loadNotes(id: string): Promise<Line[]> {
  const parts: { lines: Line[] }[] = await done((await store("notes", "readonly")).getAll(range(id)));
  return parts.flatMap((part) => part.lines);
}

/** Saves only what is new, and removes parts that are older than five minutes. */
export async function saveNotes(id: string, lines: Line[]): Promise<void> {
  const notes = await store("notes", "readwrite");
  const at = Date.now();
  notes.put({ at, lines }, [id, at + Math.random()]);
  const cursor = notes.openCursor(IDBKeyRange.bound([id, 0], [id, at - KEEP_MS]));
  cursor.onsuccess = () => {
    cursor.result?.delete();
    cursor.result?.continue();
  };
}

export async function countReports(): Promise<number> {
  return done((await store("reports", "readonly")).index("at").count(IDBKeyRange.lowerBound(Date.now() - DAY)));
}

export async function saveReport(id: string, text: string): Promise<void> {
  await done((await store("reports", "readwrite")).put({ at: Date.now(), text }, id));
}

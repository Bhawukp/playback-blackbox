/* A report is a list of notes, one per line, compressed. Without a server, it is saved as a file. */

export async function pack(text: string): Promise<Blob> {
  const plain = new Blob([text]);
  // Old TV browsers can't compress. The report page accepts both.
  if (typeof CompressionStream !== "function") return plain;
  return new Response(plain.stream().pipeThrough(new CompressionStream("gzip"))).blob();
}

export function saveFile(data: Blob, at: Date): void {
  const two = (n: number) => String(n).padStart(2, "0");
  const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join("-");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
  link.download = `playback-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.blackbox`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

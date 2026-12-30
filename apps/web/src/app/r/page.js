import Reader from "./Reader";

export const metadata = {
  title: "Open a report | Playback Black Box",
  description: "Open a Black Box report and see what the viewer saw, when the video froze, and what happened before it.",
};

export default function ReportPage() {
  return <Reader />;
}

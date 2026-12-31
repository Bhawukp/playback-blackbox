import Inbox from "./Inbox";

export const metadata = {
  title: "Inbox | Playback Black Box",
  description: "The reports that viewers sent to your own Black Box server, sorted by what went wrong.",
  robots: { index: false },
};

export default function InboxPage() {
  return <Inbox />;
}

import { Archivo } from "next/font/google";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"] });

export const metadata = {
  title: "Playback Black Box",
  description: "A flight recorder for web video players. See what went wrong when a video froze, and how to fix it.",
};

export const viewport = { themeColor: "#05191d", colorScheme: "dark" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={archivo.className}>
      <body>{children}</body>
    </html>
  );
}

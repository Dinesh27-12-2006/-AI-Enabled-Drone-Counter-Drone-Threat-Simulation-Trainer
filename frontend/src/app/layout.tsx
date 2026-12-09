import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AEGIS 3D | AI Drone & Counter-Drone Threat Simulation Trainer",
  description:
    "Next.js + Three.js + FastAPI YOLOv8 + Node.js WebSocket tactical counter-drone training command center.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-tactical-bg text-slate-100 antialiased tactical-grid">
        {children}
      </body>
    </html>
  );
}

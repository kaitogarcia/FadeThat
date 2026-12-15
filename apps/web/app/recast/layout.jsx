import { Inter, Inter_Tight } from "next/font/google";
import "./recast.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap", weight: ["300", "500", "700"] });

export const metadata = {
  title: "Recast Studio",
  description: "Private tool",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default function RecastLayout({ children }) {
  return <div className={`${inter.variable} ${interTight.variable}`}>{children}</div>;
}

import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Video Optimizer",
  description: "Optimize title, chapters, description, and SEO tags for a YouTube video.",
};

export default function Page() {
  return <ClientView />;
}

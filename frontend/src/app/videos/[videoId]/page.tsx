import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Video Optimizer",
  description: "Optimize title, chapters, description, and SEO tags for a YouTube video.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

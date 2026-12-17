import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shorts Queue",
  description: "Clip, stage, preview, and publish 9:16 YouTube Shorts directly from your studio.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

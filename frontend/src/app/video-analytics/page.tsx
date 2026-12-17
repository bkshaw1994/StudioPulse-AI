import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Content Analytics",
  description: "Video-level performance metrics for Long-Form uploads and YouTube Shorts.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

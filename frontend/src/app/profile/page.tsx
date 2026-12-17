import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile & Milestones",
  description: "Creator rank, unlocked milestones, and channel identity settings.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Comment Auto-Reply",
  description: "Configure guardrailed AI replies to viewer comments on your channel.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

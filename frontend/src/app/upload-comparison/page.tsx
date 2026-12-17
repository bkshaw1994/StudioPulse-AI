import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Upload & Top Compare",
  description: "Side-by-side performance comparison and upload cadence gaps.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

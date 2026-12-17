import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Stats",
  description: "Real-time subscriber counts, lifetime channel views, and creator KPIs.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

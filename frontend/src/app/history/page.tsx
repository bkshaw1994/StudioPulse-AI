import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Activity History",
  description: "Audit trail of AI generations, YouTube updates, Shorts, and settings changes.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

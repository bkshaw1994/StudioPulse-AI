import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Day-Wise Data",
  description: "Daily upload cadence and performance breakdown across your YouTube catalog.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

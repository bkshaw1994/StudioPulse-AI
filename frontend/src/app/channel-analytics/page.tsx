import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Channel Analytics",
  description: "In-depth YouTube channel analytics, format splits, and growth trajectory.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Studio Home",
  description: "Your YouTube channel studio, AI publishing kit generator, and snapshot history.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

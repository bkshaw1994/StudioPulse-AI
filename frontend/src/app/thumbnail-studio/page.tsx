import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Thumbnail Studio",
  description: "AI vision thumbnail critique, A/B title testing, and HD studio concepts.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

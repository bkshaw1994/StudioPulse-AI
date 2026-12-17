import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Best Upload Time",
  description: "Data-driven publishing window recommendations for Long-Form videos and Shorts.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

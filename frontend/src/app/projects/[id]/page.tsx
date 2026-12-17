import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Project Studio",
  description: "Split-pane AI workspace and streaming rewriter for custom content projects.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

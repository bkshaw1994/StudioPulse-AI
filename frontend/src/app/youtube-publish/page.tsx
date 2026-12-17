import type { Metadata } from "next";
import { requireServerAuth } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Direct Publish (Beta)",
  description: "Update live YouTube video metadata and thumbnails via OAuth 2.0.",
};

export default async function Page() {
  await requireServerAuth();
  return <ClientView />;
}

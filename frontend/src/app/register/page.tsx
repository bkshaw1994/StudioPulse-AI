import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadServerInitialState } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Create a StudioPulse AI v2 account and connect your YouTube channel or Google OAuth token.",
};

export default async function Page() {
  const { authenticated } = await loadServerInitialState();
  if (authenticated) {
    redirect("/dashboard");
  }
  return <ClientView />;
}

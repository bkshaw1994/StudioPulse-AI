import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadServerInitialState } from "@/server/workspace";
import ClientView from "./ClientView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your StudioPulse AI v2 creator workspace.",
};

export default async function Page() {
  const { authenticated } = await loadServerInitialState();
  if (authenticated) {
    redirect("/dashboard");
  }
  return <ClientView />;
}

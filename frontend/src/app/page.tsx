import { redirect } from "next/navigation";
import { loadServerInitialState } from "@/server/workspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { authenticated } = await loadServerInitialState();
  redirect(authenticated ? "/dashboard" : "/login");
}

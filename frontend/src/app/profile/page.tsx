import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Profile & Milestones",
  description: "Creator rank, unlocked milestones, and channel identity settings.",
};

export default function Page() {
  return <ClientView />;
}

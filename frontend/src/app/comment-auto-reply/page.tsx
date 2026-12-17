import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Comment Auto-Reply",
  description: "Configure guardrailed AI replies to viewer comments on your channel.",
};

export default function Page() {
  return <ClientView />;
}

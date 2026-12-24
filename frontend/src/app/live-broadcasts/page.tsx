import type { Metadata } from "next";
import ClientView from "./ClientView";

export const metadata: Metadata = {
  title: "Live Broadcasts & Go-Live Schedule",
  description:
    "Review broadcasted YouTube live streams with full stream details and find the best day and time for your next live session.",
};

export default function Page() {
  return <ClientView />;
}

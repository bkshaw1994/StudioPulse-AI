import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Shorts Queue",
  description: "Clip, stage, preview, and publish 9:16 YouTube Shorts directly from your studio.",
};

export default function Page() {
  return <ClientView />;
}

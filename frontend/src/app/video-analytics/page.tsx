import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Content Analytics",
  description: "Video-level performance metrics for Long-Form uploads and YouTube Shorts.",
};

export default function Page() {
  return <ClientView />;
}

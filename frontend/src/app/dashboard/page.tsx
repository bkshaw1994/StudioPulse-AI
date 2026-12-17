import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Studio Home",
  description: "Your YouTube channel studio, AI publishing kit generator, and snapshot history.",
};

export default function Page() {
  return <ClientView />;
}

import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Upload & Top Compare",
  description: "Side-by-side performance comparison and upload cadence gaps.",
};

export default function Page() {
  return <ClientView />;
}

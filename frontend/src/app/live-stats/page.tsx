import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Live Stats",
  description: "Real-time subscriber counts, lifetime channel views, and creator KPIs.",
};

export default function Page() {
  return <ClientView />;
}

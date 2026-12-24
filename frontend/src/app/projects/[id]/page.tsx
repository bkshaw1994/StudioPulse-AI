import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Project Studio",
  description: "Split-pane AI workspace and streaming rewriter for custom content projects.",
};

export default function Page() {
  return <ClientView />;
}

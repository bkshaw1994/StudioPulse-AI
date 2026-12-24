import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Thumbnail Studio",
  description: "AI vision thumbnail critique, A/B title testing, and HD studio concepts.",
};

export default function Page() {
  return <ClientView />;
}

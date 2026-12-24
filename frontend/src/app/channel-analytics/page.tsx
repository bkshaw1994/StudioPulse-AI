import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Channel Analytics",
  description: "In-depth YouTube channel analytics, format splits, and growth trajectory.",
};

export default function Page() {
  return <ClientView />;
}

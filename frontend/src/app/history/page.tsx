import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Activity History",
  description: "Audit trail of AI generations, YouTube updates, Shorts, and settings changes.",
};

export default function Page() {
  return <ClientView />;
}

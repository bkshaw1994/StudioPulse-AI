import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Day-Wise Data",
  description: "Daily upload cadence and performance breakdown across your YouTube catalog.",
};

export default function Page() {
  return <ClientView />;
}

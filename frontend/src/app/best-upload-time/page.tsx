import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Best Upload Time",
  description: "Data-driven publishing window recommendations for Long-Form videos and Shorts.",
};

export default function Page() {
  return <ClientView />;
}

import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "BYOK & Quota",
  description: "Manage your encrypted Gemini API key, daily quota, and account settings.",
};

export default function Page() {
  return <ClientView />;
}

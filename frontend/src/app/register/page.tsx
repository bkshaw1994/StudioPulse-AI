import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Create Account",
  description: "Create a StudioPulse AI v2 account and connect your YouTube channel or Google OAuth token.",
};

export default function Page() {
  return <ClientView />;
}

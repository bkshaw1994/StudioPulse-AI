import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Sign In",
  description: "Sign in to your StudioPulse AI v2 creator workspace.",
};

export default function Page() {
  return <ClientView />;
}

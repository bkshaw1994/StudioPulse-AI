import type { Metadata } from "next";
import ClientView from "./ClientView";


export const metadata: Metadata = {
  title: "Direct Publish (Beta)",
  description: "Update live YouTube video metadata and thumbnails via OAuth 2.0.",
};

export default function Page() {
  return <ClientView />;
}

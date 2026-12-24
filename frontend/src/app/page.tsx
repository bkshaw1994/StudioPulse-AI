"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getStoredToken } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    router.replace(getStoredToken() ? "/dashboard" : "/login");
  }, [router]);

  return (
    <div className="min-h-screen bg-studio-bg flex items-center justify-center p-6 text-xs text-studio-muted">
      Loading StudioPulse AI...
    </div>
  );
}

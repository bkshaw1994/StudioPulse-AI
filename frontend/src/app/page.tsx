"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getStoredToken } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    const token = getStoredToken();
    router.replace(token ? "/dashboard" : "/login");
  }, [router]);

  return (
    <div className="min-h-screen bg-studio-bg flex items-center justify-center">
      <div className="flex items-center gap-2 text-sm text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-studio-accent" />
        <span>Loading StudioPulse AI v2...</span>
      </div>
    </div>
  );
}

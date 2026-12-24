"use client";

import { useState } from "react";
import Link from "next/link";

export default function AuthPage() {
  const [mode, setMode] = useState<"login" | "register">("login");

  return (
    <div className="min-h-screen bg-obsidian text-on-obsidian flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-[20px] bg-surface border border-outline-variant p-8 space-y-6">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-electric-coral text-on-electric-coral flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]">graphic_eq</span>
            </span>
            <span className="font-semibold">StudioPulse AI</span>
          </Link>
          <div className="flex rounded-full bg-surface-container p-1 border border-outline-variant">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold capitalize cursor-pointer ${
                  mode === m ? "bg-electric-coral text-on-electric-coral" : "text-on-surface-variant"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h1 className="font-display text-[28px] font-bold">
            {mode === "login" ? "Welcome back, Creator" : "Create your Studio"}
          </h1>
          <p className="text-[14px] text-on-surface-variant">
            {mode === "login" ? "Sign in to manage your Shorts, Thumbnails & Analytics." : "Connect YouTube & Instagram Reels in seconds."}
          </p>
        </div>

        <form className="space-y-4">
          {mode === "register" && (
            <input
              type="text"
              placeholder="Creator / Channel Name"
              className="w-full rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[14px] focus:outline-none focus:border-electric-coral"
            />
          )}
          <input
            type="email"
            placeholder="you@creatorstudio.com"
            className="w-full rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[14px] focus:outline-none focus:border-electric-coral"
          />
          <input
            type="password"
            placeholder="Password"
            className="w-full rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[14px] focus:outline-none focus:border-electric-coral"
          />
          <button
            type="submit"
            className="w-full py-3 rounded-full bg-electric-coral text-on-electric-coral font-semibold text-[14px] hover:opacity-90 cursor-pointer"
          >
            {mode === "login" ? "Sign In to Studio" : "Create Creator Account"}
          </button>
        </form>
      </div>
    </div>
  );
}

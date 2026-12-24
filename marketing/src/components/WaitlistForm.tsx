"use client";

import { useState, type FormEvent } from "react";

export function WaitlistForm() {
  const [email, setEmail] = useState("");
  const [platform, setPlatform] = useState("Both (YouTube + Reels)");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setIsError(false);

    const trimmed = email.trim();
    if (!trimmed) {
      setIsError(true);
      setMessage("Please enter your email address.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed, platform }),
      });
      if (!res.ok) {
        setIsError(true);
        setMessage("Could not join waitlist right now. Please try again.");
        return;
      }
      setMessage("You're on the list! We'll notify you as soon as early access opens.");
      setEmail("");
    } catch {
      setIsError(true);
      setMessage("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3" noValidate>
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@creatorstudio.com"
          aria-label="Email address"
          className="flex-1 rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[15px] text-on-obsidian placeholder:text-on-surface-variant focus:outline-none focus:border-electric-coral"
        />
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value)}
          aria-label="Primary creator platform"
          className="rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[14px] text-on-obsidian focus:outline-none focus:border-electric-coral"
        >
          <option>Both (YouTube + Reels)</option>
          <option>YouTube &amp; Shorts</option>
          <option>Instagram Reels</option>
        </select>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-electric-coral text-on-electric-coral text-[14px] font-semibold hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer shrink-0"
        >
          {submitting ? "Joining..." : "Get Early Access"}
        </button>
      </div>
      {message && (
        <p role="status" className={`text-[13px] ${isError ? "text-error" : "text-success"}`}>
          {message}
        </p>
      )}
    </form>
  );
}

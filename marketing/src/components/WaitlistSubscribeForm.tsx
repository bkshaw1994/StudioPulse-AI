"use client";

import { useState, type FormEvent } from "react";

interface WaitlistSubscribeFormProps {
  compact?: boolean;
  source?: string;
}

export function WaitlistSubscribeForm({
  compact = false,
  source = "marketing-waitlist",
}: Readonly<WaitlistSubscribeFormProps>) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [youtubeChannelUrl, setYoutubeChannelUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    setIsError(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setIsError(true);
      setStatusMessage("Please enter your email address.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          fullName: fullName.trim() || undefined,
          youtubeChannelUrl: youtubeChannelUrl.trim() || undefined,
          source,
        }),
      });
      const rawText = await res.text();
      let data: { message?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as { message?: string };
        } catch {
          data = {};
        }
      }
      if (!res.ok) {
        setIsError(true);
        setStatusMessage(data.message || "Could not complete subscription.");
        return;
      }

      setIsError(false);
      setStatusMessage(
        data.message ||
          "You're on the list! We'll notify you as soon as StudioPulse AI launches."
      );
      setEmail("");
      setFullName("");
      setYoutubeChannelUrl("");
    } catch {
      setIsError(true);
      setStatusMessage("Network error while subscribing. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="waitlist-form" noValidate>
      {!compact && (
        <div className="waitlist-optional-row">
          <div>
            <label htmlFor={`waitlist-name-${source}`} className="sr-only">
              Creator name (optional)
            </label>
            <input
              id={`waitlist-name-${source}`}
              type="text"
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name (optional)"
              className="waitlist-input"
            />
          </div>
          <div>
            <label htmlFor={`waitlist-channel-${source}`} className="sr-only">
              YouTube channel URL (optional)
            </label>
            <input
              id={`waitlist-channel-${source}`}
              type="text"
              maxLength={500}
              value={youtubeChannelUrl}
              onChange={(e) => setYoutubeChannelUrl(e.target.value)}
              placeholder="YouTube channel URL or @handle (optional)"
              className="waitlist-input"
            />
          </div>
        </div>
      )}

      <div className="waitlist-submit-row">
        <label htmlFor={`waitlist-email-${source}`} className="sr-only">
          Email address for launch notification
        </label>
        <input
          id={`waitlist-email-${source}`}
          type="email"
          required
          maxLength={255}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email to get notified on launch..."
          className="waitlist-input waitlist-email"
        />
        <button type="submit" disabled={submitting} className="btn btn-primary btn-lg">
          {submitting ? "Subscribing..." : "Notify Me on Launch →"}
        </button>
      </div>

      {statusMessage && (
        <p
          role="status"
          className={`waitlist-feedback${isError ? " error" : " success"}`}
        >
          {statusMessage}
        </p>
      )}
    </form>
  );
}

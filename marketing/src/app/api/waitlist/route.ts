import { NextResponse } from "next/server";

interface WaitlistPayload {
  email?: string;
  fullName?: string;
  youtubeChannelUrl?: string;
  source?: string;
}

const EMAIL_PATTERN = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_PER_IP = 10;
const MAX_TRACKED_IPS = 2_000;
const ipRateBuckets = new Map<string, { windowStart: number; count: number }>();

function isValidEmail(email: string): boolean {
  if (email.length < 5 || email.length > 255 || email.includes("..")) return false;
  return EMAIL_PATTERN.test(email);
}

function isValidChannelUrlOrHandle(raw: string): boolean {
  if (!raw) return true;
  if (raw.startsWith("@") && raw.length <= 120 && !/\s/.test(raw)) {
    return /^@[A-Za-z0-9_.-]+$/.test(raw);
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be";
  } catch {
    return false;
  }
}

function trimTrailingSlashes(value: string): string {
  let out = value.trim();
  while (out.endsWith("/")) {
    out = out.slice(0, -1);
  }
  return out;
}

function extractIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(ip: string): number | null {
  const now = Date.now();
  if (ipRateBuckets.size >= MAX_TRACKED_IPS) {
    for (const [key, val] of ipRateBuckets.entries()) {
      if (now - val.windowStart >= RATE_WINDOW_MS) {
        ipRateBuckets.delete(key);
      }
    }
    if (ipRateBuckets.size >= MAX_TRACKED_IPS) {
      ipRateBuckets.clear();
    }
  }
  const existing = ipRateBuckets.get(ip);
  if (!existing || now - existing.windowStart >= RATE_WINDOW_MS) {
    ipRateBuckets.set(ip, { windowStart: now, count: 1 });
    return null;
  }
  existing.count += 1;
  if (existing.count > RATE_LIMIT_PER_IP) {
    return Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - existing.windowStart)) / 1000));
  }
  return null;
}

const UNIFORM_WAITLIST_MESSAGE =
  "You're on the list! We'll notify you as soon as StudioPulse AI launches.";

export async function POST(request: Request) {
  const retryAfter = checkRateLimit(extractIp(request));
  if (retryAfter !== null) {
    return NextResponse.json(
      { message: `Too many requests. Please wait ${retryAfter} seconds and try again.` },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: WaitlistPayload;
  try {
    body = (await request.json()) as WaitlistPayload;
  } catch {
    return NextResponse.json({ message: "Invalid JSON request body." }, { status: 400 });
  }

  const email = (body.email ?? "").trim().toLowerCase();
  if (!isValidEmail(email)) {
    return NextResponse.json(
      { message: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const fullName = (body.fullName ?? "").trim().slice(0, 120) || null;
  const rawChannel = (body.youtubeChannelUrl ?? "").trim().slice(0, 500);
  if (rawChannel && !isValidChannelUrlOrHandle(rawChannel)) {
    return NextResponse.json(
      { message: "Please enter a valid YouTube channel URL or @handle." },
      { status: 400 }
    );
  }
  const youtubeChannelUrl = rawChannel || null;
  const source = (body.source ?? "").trim().slice(0, 64) || "marketing-waitlist";

  // 1) Prefer Spring Boot backend API if configured and reachable (persists to Postgres + Supabase)
  const rawBackendUrl =
    process.env.BACKEND_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || "";
  if (rawBackendUrl.trim()) {
    const backendUrl = trimTrailingSlashes(rawBackendUrl);
    try {
      const backendRes = await fetch(`${backendUrl}/api/public/waitlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, fullName, youtubeChannelUrl, source }),
        signal: AbortSignal.timeout(5000),
      });
      if (backendRes.ok) {
        return NextResponse.json({ message: UNIFORM_WAITLIST_MESSAGE }, { status: backendRes.status });
      }
      if (backendRes.status >= 400 && backendRes.status < 500) {
        const text = await backendRes.text();
        let message = "Unable to complete subscription.";
        try {
          const parsed = JSON.parse(text) as { message?: string; detail?: string };
          message = parsed.detail || parsed.message || message;
        } catch {
          // ignore non-JSON error body
        }
        return NextResponse.json({ message }, { status: backendRes.status });
      }
    } catch {
      // Fall back to direct Supabase persistence below if standalone Vercel deployment
    }
  }

  // 2) Direct Supabase PostgREST persistence (works standalone on Vercel without backend)
  const supabaseUrl = trimTrailingSlashes(process.env.SUPABASE_URL || "");
  const supabaseSecret = (process.env.SUPABASE_SECRET_KEY || "").trim();
  if (!supabaseUrl || !supabaseSecret) {
    return NextResponse.json(
      { message: "Waitlist database is not configured yet. Please try again shortly." },
      { status: 503 }
    );
  }

  try {
    const insertRes = await fetch(
      `${supabaseUrl}/rest/v1/launch_subscribers?on_conflict=email`,
      {
        method: "POST",
        headers: {
          apikey: supabaseSecret,
          Authorization: `Bearer ${supabaseSecret}`,
          "Content-Type": "application/json",
          Prefer: "resolution=ignore-duplicates",
        },
        body: JSON.stringify({
          email,
          full_name: fullName,
          youtube_channel_url: youtubeChannelUrl,
          source,
        }),
        signal: AbortSignal.timeout(6000),
      }
    );

    if (!insertRes.ok && insertRes.status !== 409) {
      return NextResponse.json(
        { message: "Could not save your subscription right now. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ message: UNIFORM_WAITLIST_MESSAGE }, { status: 201 });
  } catch {
    return NextResponse.json(
      { message: "Unable to connect to launch waitlist database. Please try again." },
      { status: 502 }
    );
  }
}

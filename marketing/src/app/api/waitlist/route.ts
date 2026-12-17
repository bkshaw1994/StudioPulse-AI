import { NextResponse } from "next/server";

interface WaitlistPayload {
  email?: string;
  fullName?: string;
  youtubeChannelUrl?: string;
  source?: string;
}

function isValidEmail(email: string): boolean {
  if (email.length < 5 || email.length > 255) return false;
  const atIndex = email.indexOf("@");
  if (atIndex <= 0 || atIndex !== email.lastIndexOf("@")) return false;
  const domain = email.slice(atIndex + 1);
  const dotIndex = domain.indexOf(".");
  return dotIndex > 0 && dotIndex < domain.length - 1 && !email.includes(" ");
}

function trimTrailingSlashes(value: string): string {
  let out = value.trim();
  while (out.endsWith("/")) {
    out = out.slice(0, -1);
  }
  return out;
}

export async function POST(request: Request) {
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
  const youtubeChannelUrl = (body.youtubeChannelUrl ?? "").trim().slice(0, 500) || null;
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
      if (backendRes.ok || backendRes.status === 400) {
        const payload = await backendRes.json();
        return NextResponse.json(payload, { status: backendRes.status });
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
    const headers = {
      apikey: supabaseSecret,
      Authorization: `Bearer ${supabaseSecret}`,
      "Content-Type": "application/json",
    };

    const existingRes = await fetch(
      `${supabaseUrl}/rest/v1/launch_subscribers?email=eq.${encodeURIComponent(email)}&select=id,email,created_at&limit=1`,
      { method: "GET", headers, cache: "no-store", signal: AbortSignal.timeout(6000) }
    );
    if (existingRes.ok) {
      const rows = (await existingRes.json()) as Array<{
        id: string;
        email: string;
        created_at: string;
      }>;
      if (rows.length > 0) {
        return NextResponse.json(
          {
            id: rows[0].id,
            email: rows[0].email,
            alreadySubscribed: true,
            message:
              "You're already subscribed! We'll notify you as soon as StudioPulse AI launches.",
            createdAt: rows[0].created_at,
          },
          { status: 200 }
        );
      }
    }

    const insertRes = await fetch(`${supabaseUrl}/rest/v1/launch_subscribers`, {
      method: "POST",
      headers: {
        ...headers,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        email,
        full_name: fullName,
        youtube_channel_url: youtubeChannelUrl,
        source,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!insertRes.ok) {
      return NextResponse.json(
        { message: "Could not save your subscription right now. Please try again." },
        { status: 502 }
      );
    }

    const inserted = (await insertRes.json()) as Array<{
      id: string;
      email: string;
      created_at: string;
    }>;
    const saved = inserted[0];
    return NextResponse.json(
      {
        id: saved?.id,
        email: saved?.email ?? email,
        alreadySubscribed: false,
        message: "You're on the list! We'll notify you as soon as StudioPulse AI launches.",
        createdAt: saved?.created_at,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { message: "Unable to connect to launch waitlist database. Please try again." },
      { status: 502 }
    );
  }
}

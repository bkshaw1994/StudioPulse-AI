import { AppShell } from "@/components/AppShell";
import Link from "next/link";

const KPIS = [
  { label: "Live Subscribers", value: "148,920", delta: "+1,240 (7d)", icon: "group" },
  { label: "28-Day Views", value: "2.41M", delta: "+18.4%", icon: "visibility" },
  { label: "Shorts vs Long Split", value: "68% / 32%", delta: "Shorts leading", icon: "pie_chart" },
  { label: "Best Upload Window", value: "7:30 PM EST", delta: "Today · Peak", icon: "schedule" },
];

export default function DashboardPage() {
  return (
    <AppShell title="Creator Studio Dashboard" subtitle="YouTube & Instagram Reels production overview">
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {KPIS.map((kpi) => (
            <div key={kpi.label} className="rounded-[16px] bg-surface-container border border-outline-variant p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[13px] text-on-surface-variant">{kpi.label}</span>
                <span className="material-symbols-outlined text-[18px] text-electric-coral">{kpi.icon}</span>
              </div>
              <div className="font-mono text-[26px] font-semibold tabular-nums">{kpi.value}</div>
              <div className="font-mono text-[12px] text-emerald-400 mt-1">{kpi.delta}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-[16px] bg-surface-container border border-outline-variant p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[22px] font-semibold">AI Shorts &amp; Reels Queue</h2>
              <Link href="/shorts-queue" className="text-[13px] font-semibold text-electric-coral hover:underline">
                Open 9:16 Director →
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { title: "Hook: 3 AI Tools Saving 10h/wk", time: "00:14.2", status: "Ready for Reels" },
                { title: "Behind the Scenes Studio Setup", time: "00:28.5", status: "Kinetic Captions" },
              ].map((clip) => (
                <div key={clip.title} className="rounded-[12px] bg-surface-container-low border border-outline-variant p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[12px] text-on-violet-indigo-soft bg-violet-indigo-soft px-2 py-0.5 rounded-full">
                      {clip.time} · 9:16
                    </span>
                    <span className="text-[11px] text-emerald-400 font-mono">{clip.status}</span>
                  </div>
                  <div className="font-semibold text-[14px]">{clip.title}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 rounded-[16px] bg-surface-container border border-outline-variant p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[22px] font-semibold">Comment Auto-Reply</h2>
              <Link href="/comment-auto-reply" className="text-[13px] font-semibold text-electric-coral hover:underline">
                Review All →
              </Link>
            </div>
            <div className="space-y-3">
              {[
                { user: "@alexbuilds", comment: "What mic are you using here?", draft: "Shure SM7B into a Scarlett 2i2!" },
                { user: "@creativemaya", comment: "Need a tutorial on that transition!", draft: "Dropping the full breakdown this Friday!" },
              ].map((c) => (
                <div key={c.user} className="rounded-[12px] bg-surface-container-low border border-outline-variant p-3.5 space-y-1.5">
                  <div className="text-[12px] font-semibold text-on-surface-variant">{c.user}: &ldquo;{c.comment}&rdquo;</div>
                  <div className="text-[13px] text-on-obsidian">AI Draft: {c.draft}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

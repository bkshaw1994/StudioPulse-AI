import { AppShell } from "@/components/AppShell";

export default function LiveStatsPage() {
  return (
    <AppShell title="Live Stats & Broadcasts" subtitle="Real-time subscriber counter, milestones & stream monitor">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-[16px] bg-surface-container border border-outline-variant p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-on-surface-variant">Live Subscriber Count</span>
            <span className="font-mono text-[12px] text-emerald-400">● Live 1s sync</span>
          </div>
          <div className="font-mono text-[48px] font-bold tabular-nums">148,920</div>
          <div className="space-y-2">
            <div className="flex justify-between text-[12px] font-mono">
              <span>Next Milestone: 150,000</span>
              <span>99.2%</span>
            </div>
            <div className="h-2.5 rounded-full bg-surface-container-low overflow-hidden">
              <div className="h-full w-[99%] bg-electric-coral rounded-full" />
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-[16px] bg-surface-container border border-outline-variant p-6 space-y-4">
          <h2 className="font-display text-[20px] font-semibold">Live Broadcasts</h2>
          <div className="rounded-[12px] bg-surface-container-low border border-outline-variant p-4 flex items-center justify-between">
            <div>
              <div className="font-semibold text-[14px]">Creator Q&amp;A: AI Shorts Pipeline</div>
              <div className="font-mono text-[12px] text-on-surface-variant">Scheduled · Friday 8:00 PM EST</div>
            </div>
            <span className="px-3 py-1 rounded-full bg-violet-indigo-soft text-on-violet-indigo-soft text-[12px] font-semibold">
              Upcoming
            </span>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

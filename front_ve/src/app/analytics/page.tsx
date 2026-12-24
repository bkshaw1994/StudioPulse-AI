import { AppShell } from "@/components/AppShell";

export default function AnalyticsPage() {
  return (
    <AppShell title="Channel & Video Analytics" subtitle="Long-form vs Shorts performance & retention">
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { label: "Total Watch Time (28d)", value: "142,800 hrs" },
            { label: "Avg View Duration", value: "06:42" },
            { label: "Impressions CTR", value: "8.9%" },
          ].map((m) => (
            <div key={m.label} className="rounded-[16px] bg-surface-container border border-outline-variant p-5">
              <div className="text-[13px] text-on-surface-variant">{m.label}</div>
              <div className="font-mono text-[26px] font-semibold tabular-nums mt-1">{m.value}</div>
            </div>
          ))}
        </div>

        <div className="rounded-[16px] bg-surface-container border border-outline-variant p-5">
          <h2 className="font-display text-[20px] font-semibold mb-4">Recent Videos Performance</h2>
          <div className="space-y-3">
            {[
              { title: "How I Automated My YouTube Channel with Gemini", views: "184,200", ctr: "10.2%", type: "Long" },
              { title: "3 Shorts Hooks That Doubled Retention", views: "412,900", ctr: "14.8%", type: "Short" },
            ].map((v) => (
              <div key={v.title} className="rounded-[12px] bg-surface-container-low border border-outline-variant p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="px-2 py-0.5 rounded-full bg-violet-indigo-soft text-on-violet-indigo-soft text-[11px] font-semibold mr-2">
                    {v.type}
                  </span>
                  <span className="font-semibold text-[14px]">{v.title}</span>
                </div>
                <div className="flex gap-6 font-mono text-[13px] tabular-nums">
                  <span>{v.views} views</span>
                  <span className="text-emerald-400">{v.ctr} CTR</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

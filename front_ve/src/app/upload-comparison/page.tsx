import { AppShell } from "@/components/AppShell";

export default function UploadComparisonPage() {
  return (
    <AppShell title="Upload Comparison" subtitle="Side-by-side comparison of recent uploads">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { title: "Upload A: AI Shorts Workflow", views: "184,200", ctr: "10.2%", retention: "64%" },
          { title: "Upload B: Manual Editing Breakdown", views: "92,400", ctr: "7.4%", retention: "51%" },
        ].map((u) => (
          <div key={u.title} className="rounded-[16px] bg-surface-container border border-outline-variant p-6 space-y-4">
            <h2 className="font-display text-[20px] font-semibold">{u.title}</h2>
            <div className="grid grid-cols-3 gap-3 font-mono">
              <div className="rounded-[12px] bg-surface-container-low p-3">
                <div className="text-[11px] text-on-surface-variant">Views</div>
                <div className="text-[16px] font-semibold tabular-nums">{u.views}</div>
              </div>
              <div className="rounded-[12px] bg-surface-container-low p-3">
                <div className="text-[11px] text-on-surface-variant">CTR</div>
                <div className="text-[16px] font-semibold text-emerald-400 tabular-nums">{u.ctr}</div>
              </div>
              <div className="rounded-[12px] bg-surface-container-low p-3">
                <div className="text-[11px] text-on-surface-variant">Retention</div>
                <div className="text-[16px] font-semibold tabular-nums">{u.retention}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}

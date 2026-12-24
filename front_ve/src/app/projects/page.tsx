import { AppShell } from "@/components/AppShell";

export default function ProjectsPage() {
  return (
    <AppShell title="Projects & History" subtitle="Saved creator projects and publish log">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {[
          { name: "AI Shorts Batch #14", updated: "2h ago", status: "4 Clips Ready" },
          { name: "2026 Studio Gear Tour", updated: "1d ago", status: "Published" },
          { name: "Gemini API Key Tutorial", updated: "3d ago", status: "Published" },
        ].map((p) => (
          <div key={p.name} className="rounded-[16px] bg-surface-container border border-outline-variant p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-on-violet-indigo-soft bg-violet-indigo-soft px-2.5 py-0.5 rounded-full">
                {p.status}
              </span>
              <span className="font-mono text-[12px] text-on-surface-variant">{p.updated}</span>
            </div>
            <h3 className="font-display text-[20px] font-semibold">{p.name}</h3>
          </div>
        ))}
      </div>
    </AppShell>
  );
}

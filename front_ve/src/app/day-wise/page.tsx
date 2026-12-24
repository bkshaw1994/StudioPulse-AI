import { AppShell } from "@/components/AppShell";

export default function DayWisePage() {
  return (
    <AppShell title="Day-Wise Data & Best Upload Time" subtitle="Localized audience peak windows">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-[16px] bg-surface-container border border-outline-variant p-5 space-y-4">
          <h2 className="font-display text-[20px] font-semibold">Recommended Upload Windows</h2>
          {[
            { day: "Friday", time: "7:30 PM EST", lift: "+24% reach" },
            { day: "Sunday", time: "11:00 AM EST", lift: "+19% reach" },
            { day: "Wednesday", time: "6:00 PM EST", lift: "+15% reach" },
          ].map((w) => (
            <div key={w.day} className="rounded-[12px] bg-surface-container-low border border-outline-variant p-4 flex items-center justify-between">
              <div>
                <div className="font-semibold text-[14px]">{w.day}</div>
                <div className="font-mono text-[13px] text-on-surface-variant">{w.time}</div>
              </div>
              <span className="font-mono text-[12px] text-emerald-400">{w.lift}</span>
            </div>
          ))}
        </div>

        <div className="lg:col-span-7 rounded-[16px] bg-surface-container border border-outline-variant p-5 space-y-3">
          <h2 className="font-display text-[20px] font-semibold">Day-Wise Performance Log</h2>
          {[
            { date: "Dec 24", views: "84,120", subs: "+410" },
            { date: "Dec 23", views: "76,400", subs: "+355" },
            { date: "Dec 22", views: "91,850", subs: "+520" },
          ].map((d) => (
            <div key={d.date} className="rounded-[12px] bg-surface-container-low border border-outline-variant p-4 flex items-center justify-between font-mono text-[13px] tabular-nums">
              <span>{d.date}</span>
              <span>{d.views} views</span>
              <span className="text-emerald-400">{d.subs} subs</span>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

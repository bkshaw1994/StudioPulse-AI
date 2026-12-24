import { AppShell } from "@/components/AppShell";

const CLIPS = [
  { id: 1, title: "Why 90% of Shorts Fail in 2s", range: "01:12 → 01:28", duration: "00:16.0", effects: "Motion Zoom + Kinetic ASS" },
  { id: 2, title: "3 Gemini Prompts for Creators", range: "04:05 → 04:32", duration: "00:27.0", effects: "Color Pop + Auto-Crop 9:16" },
  { id: 3, title: "My 2026 Studio Gear Tour", range: "08:40 → 09:04", duration: "00:24.0", effects: "xfade + Captions" },
];

export default function ShortsQueuePage() {
  return (
    <AppShell title="Shorts Queue (9:16 Director)" subtitle="Auto-cut YouTube videos or local .mp4/.mov files into vertical clips">
      <div className="space-y-6">
        <div className="rounded-[16px] bg-surface-container border border-outline-variant p-5 flex flex-col md:flex-row gap-3">
          <input
            type="text"
            placeholder="Paste YouTube URL or drop local .mp4/.mov file..."
            className="flex-1 rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[14px] focus:outline-none focus:border-electric-coral"
          />
          <button type="button" className="px-5 py-3 rounded-full bg-violet-indigo text-on-violet-indigo text-[14px] font-semibold cursor-pointer">
            Cut from Local Video
          </button>
          <button type="button" className="px-5 py-3 rounded-full bg-electric-coral text-on-electric-coral text-[14px] font-semibold cursor-pointer">
            Auto-Cut with AI
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {CLIPS.map((clip) => (
            <div key={clip.id} className="rounded-[16px] bg-surface-container border border-outline-variant p-5 space-y-4">
              <div className="aspect-[9/14] rounded-[12px] bg-surface-container-low border border-outline-variant flex flex-col justify-between p-4">
                <span className="self-start px-2.5 py-1 rounded-full bg-obsidian/80 font-mono text-[11px]">{clip.duration} · 9:16</span>
                <div className="text-center font-display text-[18px] font-bold text-electric-coral">KINETIC CAPTIONS PREVIEW</div>
                <span className="font-mono text-[11px] text-on-surface-variant">{clip.range}</span>
              </div>
              <div>
                <h3 className="font-semibold text-[15px]">{clip.title}</h3>
                <p className="text-[12px] text-on-surface-variant mt-1">{clip.effects}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="flex-1 py-2 rounded-full bg-electric-coral text-on-electric-coral text-[12px] font-semibold cursor-pointer">
                  Publish Short
                </button>
                <button type="button" className="flex-1 py-2 rounded-full bg-violet-indigo text-on-violet-indigo text-[12px] font-semibold cursor-pointer">
                  Send to Reels
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

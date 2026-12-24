import { AppShell } from "@/components/AppShell";

export default function ThumbnailStudioPage() {
  return (
    <AppShell title="Thumbnail Studio" subtitle="AI thumbnail generation & CTR critique">
      <div className="space-y-6">
        <div className="rounded-[16px] bg-surface-container border border-outline-variant p-5 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            placeholder="Describe your video hook (e.g. 'Shocked face + glowing Gemini logo, high contrast')..."
            className="flex-1 rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[14px] focus:outline-none focus:border-electric-coral"
          />
          <button type="button" className="px-6 py-3 rounded-full bg-electric-coral text-on-electric-coral text-[14px] font-semibold cursor-pointer">
            Generate Concepts
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            { label: "Concept A · High Contrast", ctr: "+18.4% CTR", score: "94/100" },
            { label: "Concept B · Minimalist", ctr: "+14.1% CTR", score: "88/100" },
            { label: "Concept C · Split Screen", ctr: "+16.8% CTR", score: "91/100" },
          ].map((c) => (
            <div key={c.label} className="rounded-[16px] bg-surface-container border border-outline-variant p-4 space-y-3">
              <div className="aspect-video rounded-[12px] bg-surface-container-low border border-outline-variant flex items-center justify-center font-mono text-[13px] text-on-surface-variant">
                1280 × 720 Preview
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[14px]">{c.label}</span>
                <span className="font-mono text-[12px] text-emerald-400">{c.ctr}</span>
              </div>
              <div className="font-mono text-[12px] text-on-surface-variant">AI Critic Score: {c.score}</div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

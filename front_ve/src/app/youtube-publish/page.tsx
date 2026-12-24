import { AppShell } from "@/components/AppShell";

export default function YoutubePublishPage() {
  return (
    <AppShell title="YouTube Publish" subtitle="OAuth direct publish with ranked titles & 00:00 chapters">
      <div className="max-w-3xl rounded-[16px] bg-surface-container border border-outline-variant p-6 space-y-4">
        <input
          type="text"
          defaultValue="I Automated My Entire YouTube Shorts Pipeline with Gemini"
          className="w-full rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 text-[15px] focus:outline-none focus:border-electric-coral"
        />
        <textarea
          rows={5}
          defaultValue={"00:00 Intro\n01:12 Auto-Cutting 9:16 Shorts\n04:05 Thumbnail CTR Critic\n06:30 Best Upload Time"}
          className="w-full rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 font-mono text-[13px] focus:outline-none focus:border-electric-coral"
        />
        <div className="flex justify-end gap-3">
          <button type="button" className="px-5 py-2.5 rounded-full bg-surface-container-high border border-outline-variant text-[13px] font-semibold cursor-pointer">
            Save Draft
          </button>
          <button type="button" className="px-6 py-2.5 rounded-full bg-electric-coral text-on-electric-coral text-[13px] font-semibold cursor-pointer">
            Publish to YouTube
          </button>
        </div>
      </div>
    </AppShell>
  );
}

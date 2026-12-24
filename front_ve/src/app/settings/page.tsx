import { AppShell } from "@/components/AppShell";

export default function SettingsPage() {
  return (
    <AppShell title="Profile & Settings" subtitle="Connected accounts & encrypted BYO Gemini API Key">
      <div className="max-w-2xl space-y-6">
        <div className="rounded-[16px] bg-surface-container border border-outline-variant p-6 space-y-4">
          <h2 className="font-display text-[20px] font-semibold">BYO Gemini API Key (AES-256-GCM)</h2>
          <p className="text-[13px] text-on-surface-variant">
            Your Gemini API key is encrypted at rest and used only for your studio generations.
          </p>
          <div className="flex gap-3">
            <input
              type="password"
              placeholder="AIzaSy..."
              className="flex-1 rounded-[12px] bg-surface-container-low border border-outline-variant px-4 py-3 font-mono text-[14px] focus:outline-none focus:border-electric-coral"
            />
            <button type="button" className="px-6 py-3 rounded-full bg-electric-coral text-on-electric-coral text-[14px] font-semibold cursor-pointer">
              Save Key
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

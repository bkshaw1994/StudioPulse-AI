import { AppShell } from "@/components/AppShell";

export default function CommentAutoReplyPage() {
  return (
    <AppShell title="Comment Auto-Reply" subtitle="AI-drafted YouTube comment replies">
      <div className="space-y-4">
        {[
          { author: "@alexbuilds", video: "AI Shorts Workflow", comment: "What mic are you using?", draft: "Shure SM7B into a Scarlett 2i2!" },
          { author: "@creativemaya", video: "Thumbnail CTR Guide", comment: "Can you share the prompt?", draft: "Pinned the exact prompt in the description!" },
        ].map((item) => (
          <div key={item.author} className="rounded-[16px] bg-surface-container border border-outline-variant p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-[12px] font-mono text-on-surface-variant">
                {item.author} · {item.video}
              </div>
              <div className="text-[15px]">&ldquo;{item.comment}&rdquo;</div>
              <div className="text-[13px] text-on-electric-coral-soft">AI Draft: {item.draft}</div>
            </div>
            <button type="button" className="px-5 py-2.5 rounded-full bg-electric-coral text-on-electric-coral text-[13px] font-semibold shrink-0 cursor-pointer">
              Approve &amp; Reply
            </button>
          </div>
        ))}
      </div>
    </AppShell>
  );
}

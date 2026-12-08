const showDevelopmentPreviewBanner = false;

export function DraftPreviewNotice() {
  if (!showDevelopmentPreviewBanner || process.env.NODE_ENV !== "development") return null;

  return (
    <aside
      aria-label="Development article preview"
      className="border-b border-amber-200 bg-amber-50 px-6 py-3 text-center text-sm text-amber-950"
    >
      Development preview: unpublished articles are visible locally for review. They are excluded from production builds.
    </aside>
  );
}

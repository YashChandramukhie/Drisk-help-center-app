export function ArticleTitle({ children }: { children: string }) {
  return (
    <>
      {children}
      <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 align-middle text-xs font-semibold uppercase tracking-wide text-amber-900">
        Draft
      </span>
    </>
  );
}

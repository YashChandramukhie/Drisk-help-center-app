import { notFound } from "next/navigation";
import { ArticleContent } from "../../../components/article-content";
import { Breadcrumbs } from "../../../components/breadcrumbs";
import { DraftPreviewNotice } from "../../../components/draft-preview-notice";
import { SiteFooter } from "../../../components/site-footer";
import { SiteHeader } from "../../../components/site-header";
import { ArticleTitle } from "../../../components/article-title";
import {
  getCollection,
  getVisibleArticle,
  helpCentre,
  visibleArticles,
} from "../../../lib/content";

export function generateStaticParams() {
  const visibleParams = visibleArticles.map((article) => ({ slug: article.slug }));

  // Static export requires at least one generated param. This placeholder
  // renders the not-found page and contains no draft article content.
  return visibleParams.length > 0
    ? visibleParams
    : [{ slug: "__no-published-articles__" }];
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = getVisibleArticle(slug);
  if (!article) notFound();

  const collection = getCollection(article.collectionId);
  const hasInlineRelated = article.sections?.some((section) => section.blocks.some((block) => block.type === "related-list"));
  const firstBlock = article.sections?.[0]?.blocks[0];
  const showSummary = !hasInlineRelated || firstBlock?.type !== "paragraph" || firstBlock.text !== article.summary;

  return (
    <>
      <SiteHeader site={helpCentre.site} articles={visibleArticles} />
      <main id="main-content" className="flex-1">
        <DraftPreviewNotice />
        <div className="mx-auto max-w-4xl px-6 py-12 md:px-10 md:py-16">
          <Breadcrumbs current={article.title} collection={collection?.title} />
          <article>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-semibold uppercase tracking-widest text-P-600">{article.type}</p>
              {article.status !== "published" && (
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  {article.status[0].toUpperCase() + article.status.slice(1)} preview
                </span>
              )}
            </div>
            <h1 className="mt-3 text-h1-m font-bold md:text-h1"><ArticleTitle>{article.title}</ArticleTitle></h1>
            {showSummary && <p className="mt-5 text-lg leading-8 text-N-600">{article.summary}</p>}
            <ArticleContent article={article} />
          </article>
        </div>
      </main>
      <SiteFooter site={helpCentre.site} />
    </>
  );
}

import Image from "next/image";
import Link from "next/link";
import { createArticleLinkIndex, splitArticleRelated } from "../lib/article-links";
import { helpCentre, visibleArticles } from "../lib/content";
import type { ContentBlock, HelpCentreArticle, ListBlock, TextLink } from "../lib/content";

const articleLinks = createArticleLinkIndex(helpCentre.articles, visibleArticles);
const externalLinkStyle = "font-semibold text-P-600 underline hover:text-P-800";

function LinkedText({ text, links: existing }: { text: string; links?: TextLink[] }) {
  const { links } = articleLinks.inline(text, existing);
  const parts = links.map(({ start, href, label }, index) => {
    const content = href.startsWith("/")
      ? <Link href={href} className="article-link">{label}</Link>
      : <a href={href} className={externalLinkStyle}>{label}</a>;
    return <span key={start}>{text.slice(links[index - 1]?.end ?? 0, start)}{content}</span>;
  });
  return <>{parts}{text.slice(links.at(-1)?.end ?? 0)}</>;
}

function ArticleList({ block }: { block: ListBlock }) {
  const items = block.items.map((item, index) => (
    <li key={index} className="whitespace-pre-line">
      <LinkedText text={item} links={block.itemLinks?.find((entry) => entry.item === index)?.links} />
      {block.sublists?.filter(({ after }) => after === index).map(({ list }, childIndex) => (
        <ArticleList key={childIndex} block={list} />
      ))}
    </li>
  ));
  return block.type === "ordered-list" ? <ol start={block.start}>{items}</ol> : <ul>{items}</ul>;
}

function ContentBlockView({ block }: { block: ContentBlock }) {
  switch (block.type) {
    case "paragraph":
      return <p className="whitespace-pre-line"><LinkedText text={block.text} links={block.links} /></p>;
    case "caption":
      return <p className="text-sm italic"><LinkedText text={block.text} /></p>;
    case "heading":
      return block.level === 3 ? <h4><LinkedText text={block.text} /></h4> : <h3><LinkedText text={block.text} /></h3>;
    case "ordered-list":
    case "bullet-list":
      return <ArticleList block={block} />;
    case "related-list":
      return null;
    case "table":
      return (
        <div className="overflow-x-auto">
          <table>
            <thead><tr>{block.headers.map((header) => <th key={header} scope="col"><LinkedText text={header} /></th>)}</tr></thead>
            <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td className="whitespace-pre-line" key={`${rowIndex}-${cellIndex}`}><LinkedText text={cell} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case "image":
      return (
        <figure>
          <a href={block.src} className="article-image-link" aria-label={`View full-size screenshot: ${block.alt}`}>
            <Image src={block.src} alt={block.alt} width={block.width ?? 1200} height={block.height ?? 675} />
          </a>
          {block.caption && <figcaption><LinkedText text={block.caption} /></figcaption>}
        </figure>
      );
  }
}

export function ArticleContent({ article }: { article: HelpCentreArticle }) {
  const { sections } = splitArticleRelated(article);
  const { links } = articleLinks.related(article);
  if (!sections || sections.length === 0) {
    return <p>This article does not have published content yet.</p>;
  }

  return (
    <>
      <div className="article-content">
        {sections.map((section) => (
          <section key={section.id} aria-labelledby={`${section.id}-heading`}>
            <h2 id={`${section.id}-heading`}>{section.title}</h2>
            {section.blocks.map((block, index) => (
              <ContentBlockView key={`${section.id}-${block.type}-${index}`} block={block} />
            ))}
          </section>
        ))}
      </div>
      {links.length > 0 && (
        <section aria-labelledby="related-heading" className="mt-14 border-t border-N-200 pt-8">
          <h2 id="related-heading" className="text-h2-m font-semibold md:text-h2">Related articles</h2>
          <ul className="mt-4 space-y-3">
            {links.map(({ href, label }) => (
              <li key={href}><Link href={href} className="article-link">{label}</Link></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

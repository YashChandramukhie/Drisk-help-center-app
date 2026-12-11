import { articleIdsByCode } from "./article-source-ids.ts";
import type { HelpCentreArticle, ListBlock, TextLink } from "./content.ts";

const codeById = new Map(Object.entries(articleIdsByCode).map(([code, id]) => [id, code]));
const referenceCode = /\b[A-Z]{2}-\d{2}(?![\w-])/g;
const referenceLabel = /^\s*([A-Z]{2}-\d{2})\s*(?:—|–|â€”|â€“|-)\s*(.+)$/;

export function splitArticleRelated(article: HelpCentreArticle) {
  const references: { text: string; articleId?: string }[] = [];
  const sections = article.sections?.map((section) => ({
    ...section,
    blocks: section.blocks.filter((block, index, blocks) => {
      if (block.type === "related-list") {
        references.push(...block.items);
        return false;
      }
      if (block.type === "heading" && /^related articles$/i.test(block.text.trim())) {
        const next = blocks[index + 1];
        return next?.type !== "related-list" && next?.type !== "bullet-list" && next?.type !== "ordered-list";
      }
      if (block.type === "bullet-list" || block.type === "ordered-list") {
        const previous = blocks[index - 1];
        if (previous?.type === "heading" && /^related articles$/i.test(previous.text.trim())) {
          references.push(...block.items.map((text) => ({ text })));
          return false;
        }
      }
      return true;
    }),
  }));
  return { sections, references };
}

export function createArticleLinkIndex(articles: HelpCentreArticle[], visibleArticles: HelpCentreArticle[]) {
  const byId = new Map(articles.map((article) => [article.id, article]));
  const visibleRoutes = new Map(visibleArticles.map(({ slug, title }) => [`/articles/${slug}/`, title]));
  const labelsByCode = new Map<string, Set<string>>();
  const remember = (code: string, title: string) => {
    const names = labelsByCode.get(code) ?? new Set<string>();
    names.add(title);
    labelsByCode.set(code, names);
  };
  for (const article of articles) {
    const code = codeById.get(article.id);
    if (code) remember(code, article.title);
    for (const { text } of splitArticleRelated(article).references) {
      const match = text.match(referenceLabel);
      if (match) remember(match[1], match[2]);
    }
  }
  const comparable = (text: string) => text.toLowerCase().replace(/[’‘]/g, "'");

  function related(article: HelpCentreArticle) {
    const targets = new Map<string, { href: string; label: string }>();
    const unavailable = new Set<string>();
    const candidates = [
      ...splitArticleRelated(article).references,
      ...article.relatedArticleIds.map((articleId) => ({ text: articleId, articleId })),
    ];
    for (const { text, articleId } of candidates) {
      const code = text.match(referenceLabel)?.[1];
      const id = code ? articleIdsByCode[code] : articleId;
      const target = id ? byId.get(id) : undefined;
      if (!target || (articleId && articleId !== id)) {
        unavailable.add(`${text} (unresolved catalogue reference)`);
      } else if (!visibleRoutes.has(`/articles/${target.slug}/`)) {
        unavailable.add(`${codeById.get(target.id) ?? target.id} — ${target.title} (${target.status})`);
      } else if (target.id !== article.id) {
        const code = codeById.get(target.id);
        if (code) targets.set(target.id, { href: `/articles/${target.slug}/`, label: target.title });
        else unavailable.add(`${target.title} (no source article ID)`);
      }
    }
    return { links: [...targets.values()], unavailable: [...unavailable] };
  }

  function inline(text: string, existing: TextLink[] = []) {
    const links = existing.filter(({ href }) => !href.startsWith("/") || visibleRoutes.has(href));
    const unavailable = new Set(existing.filter(({ href }) => href.startsWith("/") && !visibleRoutes.has(href)).map(({ href }) => href));
    for (const match of text.matchAll(referenceCode)) {
      const code = match[0];
      const start = match.index;
      const codeEnd = start + code.length;
      const separator = text.slice(codeEnd).match(/^\s*(?:—|–|â€”|â€“|-)\s+/);
      const target = byId.get(articleIdsByCode[code]);
      if (!target && !separator) continue;
      if (!target || !visibleRoutes.has(`/articles/${target.slug}/`)) {
        unavailable.add(`${code} (${target?.status ?? "unknown article ID"})`);
        continue;
      }

      const titleStart = codeEnd + (separator?.[0].length ?? 0);
      const following = comparable(text.slice(titleStart));
      const alias = separator && [...(labelsByCode.get(code) ?? [])]
        .filter((title) => following.startsWith(comparable(title)) && !/[a-z0-9]/i.test(following[title.length] ?? ""))
        .sort((a, b) => b.length - a.length)[0];
      const end = alias ? titleStart + alias.length : codeEnd;
      const href = `/articles/${target.slug}/`;
      const overlap = links.findIndex((link) => start < link.end && end > link.start);
      if (overlap === -1) links.push({ start, end, href });
      else if (links[overlap].start === start && links[overlap].href === href && links[overlap].end < end) {
        links[overlap] = { start, end, href };
      }
    }
    return {
      links: links.sort((a, b) => a.start - b.start).map((link) => ({
        ...link,
        label: visibleRoutes.get(link.href) ?? text.slice(link.start, link.end),
      })),
      unavailable: [...unavailable],
    };
  }

  return { related, inline };
}

function listText(list: ListBlock): string {
  return [list.items.join(" "), ...(list.sublists ?? []).map(({ list }) => listText(list))].join(" ");
}

export function toSearchArticle(article: HelpCentreArticle) {
  const { sections } = splitArticleRelated(article);
  const body = sections?.flatMap((section) => section.blocks).map((block) => {
    switch (block.type) {
      case "ordered-list":
      case "bullet-list": return listText(block);
      case "table": return [block.headers, ...block.rows].flat().join(" ");
      case "image": return `${block.alt} ${block.caption ?? ""}`;
      case "related-list": return "";
      default: return block.text;
    }
  }).join(" ") ?? "";
  const { title, summary, slug, status } = article;
  return { title, summary, slug, status, searchText: [title, summary, article.keywords.join(" "), body].join(" ").toLowerCase() };
}

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createArticleLinkIndex, splitArticleRelated, toSearchArticle } from "../lib/article-links.ts";
import { articleIdsByCode } from "../lib/article-source-ids.ts";
import test from "node:test";
import {
  filterVisibleArticles,
  getCollectionArticleCount,
  getVisibleArticle,
  getVisibleArticlesForCollection,
  helpCentre,
  validateData,
} from "../lib/content.ts";
import type { HelpCentreArticle } from "../lib/content.ts";

const baseArticle = {
  id: "article",
  slug: "article",
  collectionId: "collection",
  type: "concept" as const,
  title: "Article",
  summary: "Summary",
  keywords: ["article"],
  relatedArticleIds: [],
  contentOwner: null,
  lastReviewedDate: null,
};

function article(status: HelpCentreArticle["status"], id: string = status): HelpCentreArticle {
  return { ...baseArticle, id, slug: id, status };
}

function dataWithStatus(status: string) {
  return {
    site: { name: "DRisk", title: "Help Centre", heading: "Help", description: "Description" },
    collections: [{ id: "collection", title: "Collection", description: "Description" }],
    articles: [{ ...baseArticle, status }],
  };
}

test("accepts exactly all four article statuses", () => {
  for (const status of ["draft", "review", "published", "hold"] as const) {
    const result = validateData(dataWithStatus(status));
    assert.equal(result.articles[0].status, status);
  }
});

test("rejects unsupported or differently-cased statuses", () => {
  for (const status of ["Draft", "PUBLISHED", "archived", ""] as const) {
    assert.throws(() => validateData(dataWithStatus(status)), /articles\[0\](?:\.status| has)/);
  }
});

test("production visibility includes only published articles", () => {
  const articles = [article("draft"), article("review"), article("published"), article("hold")];

  assert.deepEqual(
    filterVisibleArticles(articles, false).map((visibleArticle) => visibleArticle.status),
    ["published"],
  );
  assert.deepEqual(
    filterVisibleArticles(articles, true).map((visibleArticle) => visibleArticle.status),
    ["draft", "review", "published", "hold"],
  );
});

test("production filtering applies to pages, navigation, search inputs, related articles and counts", () => {
  const articles = [
    article("draft"),
    article("review"),
    article("published"),
    article("hold"),
  ];
  const productionArticles = filterVisibleArticles(articles, false);

  assert.equal(getVisibleArticle("draft", productionArticles), undefined);
  assert.equal(getVisibleArticle("review", productionArticles), undefined);
  assert.equal(getVisibleArticle("hold", productionArticles), undefined);
  assert.equal(getVisibleArticle("published", productionArticles)?.status, "published");
  assert.deepEqual(getVisibleArticlesForCollection("collection", productionArticles), [articles[2]]);
  assert.equal(getCollectionArticleCount("collection", productionArticles), 1);
});

test("uses the approved collection order and canonical IDs", () => {
  assert.deepEqual(
    helpCentre.collections.map((collection) => collection.id),
    [
      "getting-started",
      "users-and-administration",
      "frameworks-scoping-and-controls",
      "evidence",
      "audit-management",
      "risk-management",
      "document-and-policy-management",
      "tasks-and-workflows",
      "integrations",
      "reports-and-dashboards",
      "third-party-risk-management",
      "troubleshooting-and-known-issues",
      "trust-and-data-protection",
    ],
  );
});

test("uses the 60-article source inventory and intended collection mappings", () => {
  const expectedByPrefix = {
    AD: ["understand-users-roles-permissions", "invite-edit-and-deactivate-users", "change-a-user-s-role"],
    AU: ["review-compliance-readiness", "prepare-for-an-external-audit-using-audit-view", "give-an-external-auditor-access", "view-and-export-the-audit-trail"],
    DP: ["use-the-policy-template-library", "upload-a-policy-and-manage-versions", "send-a-policy-for-review-and-approval", "link-a-policy-to-controls"],
    EV: ["upload-and-link-evidence", "replace-evidence-and-view-version-history", "find-controls-with-missing-evidence"],
    FW: ["view-and-select-compliance-framework", "define-your-compliance-scope", "view-and-download-your-statement-of-applicability", "mark-a-control-not-applicable-and-record-the-justification", "understand-framework-requirements", "activate-controls-from-the-control-library", "assign-a-control-owner-and-target-date", "create-customer-defined-control", "map-controls-to-requirements", "reuse-controls-across-frameworks", "submit-approve-or-request-changes-to-a-control", "add-another-framework-to-your-account", "supported-frameworks-and-versions"],
    GS: ["welcome-to-drisk", "drisk-platform-terminology", "sign-in-and-reset-your-password", "navigate-drisk-dashboard", "your-first-30-days", "overview-of-drisk-modules"],
    IN: ["connect-jira", "connect-servicenow", "connect-confluence", "send-a-risk-treatment-action-to-jira-and-track-its-status"],
    KI: ["approval-card-shows-the-wrong-description", "error-fail-to-apply-action-request-changes", "password-reset-email-not-received", "jira-tickets-not-syncing"],
    RM: ["how-drisk-scores-risk", "create-a-risk", "add-risks-from-the-ai-risk-bank", "choose-a-treatment-and-record-residual-risk", "review-the-risk-register-and-heatmap"],
    RP: ["run-a-compliance-report", "run-a-risk-register-or-heatmap-report", "export-and-share-a-report"],
    TP: ["tprm-overview", "add-and-onboard-a-vendor", "send-a-vendor-assessment-questionnaire", "understand-vendor-risk-scores", "schedule-periodic-vendor-reviews", "link-vendor-findings-to-a-jira-or-servicenow-ticket"],
    TR: ["how-drisk-protects-your-data", "find-drisk-s-privacy-policy-dpa-and-subscriber-agreement"],
    TW: ["create-and-assign-a-compliance-task", "set-up-an-approval-or-escalation-rule", "track-open-and-overdue-tasks"],
  } as const;
  const collectionByPrefix = {
    AD: "users-and-administration", AU: "audit-management", DP: "document-and-policy-management",
    EV: "evidence", FW: "frameworks-scoping-and-controls", GS: "getting-started", IN: "integrations",
    KI: "troubleshooting-and-known-issues", RM: "risk-management", RP: "reports-and-dashboards",
    TP: "third-party-risk-management", TR: "trust-and-data-protection", TW: "tasks-and-workflows",
  } as const;
  const imported = Object.entries(expectedByPrefix).flatMap(([prefix, slugs]) =>
    slugs.map((slug, index) => ({ id: `${prefix}-${String(index + 1).padStart(2, "0")}`, slug, collectionId: collectionByPrefix[prefix as keyof typeof collectionByPrefix] })),
  );
  const bySlug = new Map(helpCentre.articles.map((article) => [article.slug, article]));

  assert.equal(imported.length, 60);
  assert.equal(new Set(helpCentre.articles.map((article) => article.id)).size, helpCentre.articles.length);
  assert.equal(new Set(helpCentre.articles.map((article) => article.slug)).size, helpCentre.articles.length);
  for (const expected of imported) {
    const article = bySlug.get(expected.slug);
    assert.ok(article, `${expected.id} is present in the manifest`);
    assert.equal(article.collectionId, expected.collectionId, expected.id);
    assert.equal(article.id, expected.slug, `${expected.id} preserves its article identity`);
    assert.equal(article.slug, expected.slug, `${expected.id} preserves its URL slug`);
    assert.equal(articleIdsByCode[expected.id], article.id, `${expected.id} resolves to its catalogue ID`);
    assert.equal(article.status, ["EV-02", "TW-02", "IN-02", "IN-03"].includes(expected.id) ? "hold" : "published");
  }
});

test("consolidates GS-06 references and excludes held articles from public discovery", () => {
  const article = helpCentre.articles.find(({ id }) => id === articleIdsByCode["GS-06"]);
  assert.ok(article);
  const { sections } = splitArticleRelated(article);
  const blocks = sections?.flatMap((section) => section.blocks) ?? [];
  assert.equal(blocks.some((block) => block.type === "heading" && block.text === "Related articles"), false);
  const publicArticles = filterVisibleArticles(helpCentre.articles, false);
  const previewArticles = filterVisibleArticles(helpCentre.articles, true);
  const catalogue = createArticleLinkIndex(helpCentre.articles, publicArticles);
  const { links: currentLinks } = catalogue.related(article);
  assert.deepEqual(currentLinks, article.relatedArticleIds.flatMap((id) => {
    const target = helpCentre.articles.find((entry) => entry.id === id);
    return target?.status === "published" ? [{ label: target.title, href: `/articles/${target.slug}/` }] : [];
  }));

  const index = createArticleLinkIndex(helpCentre.articles, previewArticles);
  const { links } = index.related(article);
  assert.deepEqual(links, article.relatedArticleIds.map((id) => {
    const target = previewArticles.find((entry) => entry.id === id);
    assert.ok(target);
    return { label: target.title, href: `/articles/${target.slug}/` };
  }));
  assert.deepEqual(links[0], { label: "Welcome to DRisk", href: "/articles/welcome-to-drisk/" });
  const paragraph = blocks.find((block) => block.type === "paragraph" && block.text.includes("see GS-01"));
  assert.ok(paragraph?.type === "paragraph");
  const [inline] = index.inline(paragraph.text).links;
  assert.equal(inline.href, links[0].href);
  assert.equal(inline.label, links[0].label);
  assert.equal(paragraph.text.slice(inline.start, inline.end), "GS-01 — Welcome to DRisk");
  assert.equal(paragraph.text.slice(inline.end), ".");
  if (!currentLinks.some(({ href }) => href === inline.href)) {
    assert.deepEqual(catalogue.inline(paragraph.text).links, []);
  }

  const publicSearch = publicArticles.map(toSearchArticle);
  for (const code of ["EV-02", "TW-02", "IN-02", "IN-03"]) {
    const id = articleIdsByCode[code];
    assert.equal(getVisibleArticle(id, publicArticles), undefined);
    assert.equal(getVisibleArticle(id, previewArticles)?.status, "hold");
    assert.equal(publicSearch.some(({ slug }) => slug === id), false);
    assert.equal(publicArticles.some((item) => catalogue.related(item).links.some(({ href }) => href === `/articles/${id}/`)), false);
    assert.deepEqual(catalogue.inline(`See ${code} — Held article.`).links, []);
    assert.equal(index.inline(`See ${code}`).links[0]?.href, `/articles/${id}/`);
  }
  assert.equal(getCollectionArticleCount("evidence", publicArticles), 2);
  assert.equal(getCollectionArticleCount("tasks-and-workflows", publicArticles), 2);
  assert.equal(getCollectionArticleCount("integrations", publicArticles), 2);
});

test("uses canonical inline titles while preserving offsets and external link text", () => {
  const id = articleIdsByCode["AD-01"];
  const target = { ...article("published", id), title: "Understand Users, Roles and Permissions" };
  const index = createArticleLinkIndex([target], [target]);
  const href = `/articles/${id}/`;
  const text = "See AD-01 — Understand users, roles and permissions, then read more.";
  const start = text.indexOf("AD-01");
  const end = text.indexOf(", then");
  assert.deepEqual(index.inline(text, [{ start, end: start + 5, href }]).links, [
    { start, end, href, label: target.title },
  ]);
  assert.deepEqual(index.inline("AD-01", [{ start: 0, end: 5, href: "https://example.com/" }]).links, [
    { start: 0, end: 5, href: "https://example.com/", label: "AD-01" },
  ]);
  assert.deepEqual(index.inline("See ZZ-99 — Missing article."), {
    links: [],
    unavailable: ["ZZ-99 (unknown article ID)"],
  });
});

test("keeps verification notes in source data and out of visible article content", () => {
  const verificationSlugs = [
    "add-and-onboard-a-vendor", "send-a-vendor-assessment-questionnaire", "understand-vendor-risk-scores",
    "schedule-periodic-vendor-reviews", "link-vendor-findings-to-a-jira-or-servicenow-ticket",
    "approval-card-shows-the-wrong-description", "error-fail-to-apply-action-request-changes",
    "password-reset-email-not-received", "jira-tickets-not-syncing", "how-drisk-protects-your-data",
    "find-drisk-s-privacy-policy-dpa-and-subscriber-agreement", "replace-evidence-and-view-version-history",
    "set-up-an-approval-or-escalation-rule",
  ];
  const readArticle = (slug: string) => readFileSync(new URL(`../data/articles/${slug}.json`, import.meta.url), "utf8");
  assert.doesNotMatch(readArticle("tprm-overview"), /\[VERIFY/);
  for (const slug of verificationSlugs) {
    assert.match(readArticle(slug), /\[VERIFY/, slug);
  }
  for (const developmentPreview of [true, false]) {
    const visibleContent = filterVisibleArticles(helpCentre.articles, developmentPreview);
    assert.doesNotMatch(JSON.stringify(visibleContent), /\[VERIFY|reviewNotes/);
  }
});

test("omits withheld screenshot captions and placeholders from production", () => {
  const blocks = (articles: HelpCentreArticle[]) =>
    articles.flatMap((article) => article.sections?.flatMap((section) => section.blocks) ?? []);
  const production = blocks(filterVisibleArticles(helpCentre.articles, false));
  const preview = blocks(filterVisibleArticles(helpCentre.articles, true));
  const placeholder = (block: (typeof production)[number]) =>
    "text" in block && /^\s*\[\s*SCREENSHOT\b/i.test(block.text);
  const images = production.filter((block) => block.type === "image");

  assert.ok(preview.some((block) => block.type === "caption"));
  assert.ok(preview.some(placeholder));
  assert.equal(production.some((block) => block.type === "caption" || placeholder(block)), false);
  assert.equal(images.length, 12);
  assert.equal(images.filter((block) => block.caption).length, 7);
  assert.deepEqual(images, blocks(helpCentre.articles.filter(({ status }) => status === "published"))
    .filter((block) => block.type === "image"));
});

test("preserves IDs, slugs and statuses for existing prototype articles", () => {
  const expected = new Map([
    ["manage-organisation-settings", "manage-organisation-settings"],
    ["report-an-issue", "report-an-issue"],
  ]);

  for (const [id, slug] of expected) {
    const article = helpCentre.articles.find((candidate) => candidate.id === id);
    assert.equal(article?.slug, slug);
    assert.equal(article?.status, "draft");
  }
});

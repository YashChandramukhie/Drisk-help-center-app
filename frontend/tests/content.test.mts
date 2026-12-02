import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  filterVisibleArticles,
  getCollectionArticleCount,
  getVisibleArticle,
  getVisibleArticlesForCollection,
  helpCentre,
  isGenuineContentOwner,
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
  version: "0.1",
  relatedArticleIds: [],
  contentOwner: null,
  lastReviewedDate: null,
};

function article(status: HelpCentreArticle["status"], id = status): HelpCentreArticle {
  return { ...baseArticle, id, slug: id, status };
}

function articleInCollection(
  status: HelpCentreArticle["status"],
  id: string,
  collectionId: string,
): HelpCentreArticle {
  return { ...article(status, id), collectionId };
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
    const result = validateData({
      ...dataWithStatus(status),
      articles: [{ ...baseArticle, status, version: status === "published" ? "1.0" : "0.1", contentOwner: status === "published" ? "Documentation team" : null, lastReviewedDate: status === "published" ? "2026-10-22" : null }],
    });
    assert.equal(result.articles[0].status, status);
  }
});

test("rejects unsupported or differently-cased statuses", () => {
  for (const status of ["Draft", "PUBLISHED", "archived", ""] as const) {
    assert.throws(() => validateData(dataWithStatus(status)), /articles\[0\](?:\.status| has)/);
  }
});

test("accepts valid two-part article versions for every status", () => {
  for (const status of ["draft", "review", "published", "hold"] as const) {
    const result = validateData({
      ...dataWithStatus(status),
      articles: [
        {
          ...baseArticle,
          status,
          version: status === "published" ? "1.0" : "0.1",
          contentOwner: status === "published" ? "Documentation team" : null,
          lastReviewedDate: status === "published" ? "2026-10-22" : null,
        },
      ],
    });
    assert.equal(result.articles[0].version, status === "published" ? "1.0" : "0.1");
  }
});

test("rejects malformed, three-part and unnecessary leading-zero versions", () => {
  for (const version of ["", "1", "1.0.1", "v1.0", "01.0", "1.00"] as const) {
    assert.throws(
      () => validateData({ ...dataWithStatus("draft"), articles: [{ ...baseArticle, version }] }),
      /articles\[0\]\.version/,
    );
  }
});

test("requires published articles to use version 1.0 or later with genuine owner and review date", () => {
  for (const version of ["1.0", "1.1", "2.0"] as const) {
    const result = validateData({
      ...dataWithStatus("published"),
      articles: [{ ...baseArticle, status: "published", version, contentOwner: "Documentation team", lastReviewedDate: "2026-10-22" }],
    });
    assert.equal(result.articles[0].version, version);
  }

  assert.throws(
    () => validateData({ ...dataWithStatus("published"), articles: [{ ...baseArticle, status: "published", version: "0.1", contentOwner: "Documentation team", lastReviewedDate: "2026-10-22" }] }),
    /version must be at least 1\.0/,
  );
  assert.throws(
    () => validateData({ ...dataWithStatus("published"), articles: [{ ...baseArticle, status: "published", version: "1.0", contentOwner: null, lastReviewedDate: "2026-10-22" }] }),
    /contentOwner must be assigned/,
  );
  assert.throws(
    () => validateData({ ...dataWithStatus("published"), articles: [{ ...baseArticle, status: "published", version: "1.0", contentOwner: "Documentation team", lastReviewedDate: null }] }),
    /lastReviewedDate is required/,
  );
  assert.throws(
    () => validateData({ ...dataWithStatus("published"), articles: [{ ...baseArticle, status: "published", version: "1.0", contentOwner: "Documentation team", lastReviewedDate: "2026-02-30" }] }),
    /lastReviewedDate must be a valid calendar date/,
  );
});

test("rejects placeholder owners for published articles but accepts them for non-published statuses", () => {
  for (const owner of ["To be assigned", " to be assigned ", "TO BE ASSIGNED"] as const) {
    assert.equal(isGenuineContentOwner(owner), false);
    assert.throws(
      () => validateData({ ...dataWithStatus("published"), articles: [{ ...baseArticle, status: "published", version: "1.0", contentOwner: owner, lastReviewedDate: "2026-10-22" }] }),
      /contentOwner must be assigned/,
    );
  }

  for (const status of ["draft", "review", "hold"] as const) {
    const result = validateData({ ...dataWithStatus(status), articles: [{ ...baseArticle, status, version: "0.1", contentOwner: "To be assigned", lastReviewedDate: null }] });
    assert.equal(result.articles[0].contentOwner, "To be assigned");
    assert.equal(result.articles[0].lastReviewedDate, null);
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

test("reviewer builds include published and review articles only", () => {
  const articles = [article("draft"), article("review"), article("published"), article("hold")];

  assert.deepEqual(
    filterVisibleArticles(articles, false, true).map((visibleArticle) => visibleArticle.status),
    ["review", "published"],
  );
});

test("reviewer builds include review articles from every collection but production does not", () => {
  const articles = [
    article("published", "published-in-other-collection"),
    articleInCollection("review", "review-in-other-collection", "other-collection"),
    articleInCollection("draft", "draft-in-other-collection", "other-collection"),
    articleInCollection("hold", "hold-in-other-collection", "other-collection"),
  ];

  assert.deepEqual(
    filterVisibleArticles(articles, false, true).map((visibleArticle) => visibleArticle.id),
    ["published-in-other-collection", "review-in-other-collection"],
  );
  assert.deepEqual(
    filterVisibleArticles(articles, false, false).map((visibleArticle) => visibleArticle.id),
    ["published-in-other-collection"],
  );
});

test("reviewer visibility is not used for production builds", () => {
  const articles = [article("review"), article("published")];

  assert.deepEqual(
    filterVisibleArticles(articles, false, false).map((visibleArticle) => visibleArticle.status),
    ["published"],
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

test("keeps the 16-article inventory and Getting Started order", () => {
  assert.equal(helpCentre.articles.length, 16);

  const gettingStarted = helpCentre.articles.filter((article) => article.collectionId === "getting-started");
  assert.deepEqual(
    gettingStarted.map((article) => ({ id: article.id, slug: article.slug })),
    [
      { id: "welcome-to-drisk", slug: "welcome-to-drisk" },
      { id: "drisk-platform-terminology", slug: "drisk-platform-terminology" },
      { id: "sign-in-and-reset-your-password", slug: "sign-in-and-reset-your-password" },
      { id: "navigate-drisk-dashboard", slug: "navigate-drisk-dashboard" },
      { id: "your-first-30-days", slug: "your-first-30-days" },
      { id: "overview-of-drisk-modules", slug: "overview-of-drisk-modules" },
    ],
  );
  assert.ok(gettingStarted.every((article) => article.status === "review" && article.version === "0.1"));
  assert.ok(helpCentre.articles.every((article) => /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(article.version)));
});

test("keeps the excluded assessments article schema-compatible at version 0.1", () => {
  const excludedArticle = JSON.parse(
    readFileSync("data/articles/understand-assessments-and-tests.json", "utf8"),
  ) as unknown;
  const result = validateData({
    site: helpCentre.site,
    collections: [
      ...helpCentre.collections,
      { id: "assessments-and-tests", title: "Assessments and Tests", description: "Assessment guidance" },
    ],
    articles: [...helpCentre.articles, excludedArticle],
  });
  const resultArticle = result.articles.find((article) => article.id === "understand-assessments-and-tests");
  assert.equal(resultArticle?.id, "understand-assessments-and-tests");
  assert.equal(resultArticle?.version, "0.1");
  assert.equal(helpCentre.articles.some((article) => article.id === "understand-assessments-and-tests"), false);
});

test("uses the 16-article mappings and excludes assessments from the manifest", () => {
  const collectionByArticleId = new Map(helpCentre.articles.map((article) => [article.id, article.collectionId]));

  assert.deepEqual(Object.fromEntries(collectionByArticleId), {
    "welcome-to-drisk": "getting-started",
    "drisk-platform-terminology": "getting-started",
    "sign-in-and-reset-your-password": "getting-started",
    "navigate-drisk-dashboard": "getting-started",
    "your-first-30-days": "getting-started",
    "overview-of-drisk-modules": "getting-started",
    "understand-users-roles-permissions": "users-and-administration",
    "invite-edit-and-deactivate-users": "users-and-administration",
    "change-a-user-s-role": "users-and-administration",
    "view-and-select-compliance-framework": "frameworks-scoping-and-controls",
    "understand-framework-requirements": "frameworks-scoping-and-controls",
    "create-customer-defined-control": "frameworks-scoping-and-controls",
    "map-controls-to-requirements": "frameworks-scoping-and-controls",
    "upload-and-link-evidence": "evidence",
    "review-compliance-readiness": "audit-management",
    "report-an-issue": "troubleshooting-and-known-issues",
  });
  assert.equal(collectionByArticleId.has("understand-assessments-and-tests"), false);
});

test("preserves IDs, slugs and draft status for the remaining active prototype article", () => {
  const expected = new Map([
    ["report-an-issue", "report-an-issue"],
  ]);

  for (const [id, slug] of expected) {
    const article = helpCentre.articles.find((candidate) => candidate.id === id);
    assert.equal(article?.slug, slug);
    assert.equal(article?.status, "draft");
  }
});

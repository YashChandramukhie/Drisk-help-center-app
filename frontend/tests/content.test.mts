import assert from "node:assert/strict";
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

function article(status: HelpCentreArticle["status"], id = status): HelpCentreArticle {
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
  }
  assert.equal(imported.filter(({ id }) => id.startsWith("TP-")).every(({ slug }) => bySlug.get(slug)?.status === "hold"), true);
  assert.equal(imported.filter(({ id }) => !id.startsWith("TP-")).every(({ slug }) => bySlug.get(slug)?.status === "draft"), true);
});

test("preserves all imported verification notes, with TP-01 correctly excluded", () => {
  const verificationSlugs = [
    "add-and-onboard-a-vendor", "send-a-vendor-assessment-questionnaire", "understand-vendor-risk-scores",
    "schedule-periodic-vendor-reviews", "link-vendor-findings-to-a-jira-or-servicenow-ticket",
    "approval-card-shows-the-wrong-description", "error-fail-to-apply-action-request-changes",
    "password-reset-email-not-received", "jira-tickets-not-syncing", "how-drisk-protects-your-data",
    "find-drisk-s-privacy-policy-dpa-and-subscriber-agreement", "replace-evidence-and-view-version-history",
    "set-up-an-approval-or-escalation-rule",
  ];
  assert.equal(helpCentre.articles.find((article) => article.slug === "tprm-overview")?.sections?.some((section) => section.blocks.some((block) => block.type === "paragraph" && block.text.includes("[VERIFY"))), false);
  for (const slug of verificationSlugs) {
    assert.equal(helpCentre.articles.find((article) => article.slug === slug)?.sections?.some((section) => section.blocks.some((block) => block.type === "paragraph" && block.text.includes("[VERIFY"))), true, slug);
  }
});

test("preserves IDs, slugs and draft statuses for active prototype articles", () => {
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

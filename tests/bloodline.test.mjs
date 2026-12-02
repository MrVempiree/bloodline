import { test } from "node:test";
import assert from "node:assert/strict";
import {
  summarizeProfile,
  formatCardData,
  formatNumber,
  buildSampleData,
  fetchProfile,
  nextPageUrl,
} from "../app.js";

// Fixture JSON shaped like the GitHub REST API — no network in tests.
const fixtureUser = {
  login: "octocat",
  name: "The Octocat",
  bio: "GitHub mascot",
  avatar_url: "https://github.com/octocat.png",
  html_url: "https://github.com/octocat",
  followers: 12000,
  following: 9,
  public_repos: 4,
  created_at: "2020-01-01T00:00:00Z",
};

const fixtureRepos = [
  { name: "alpha", stargazers_count: 100, forks_count: 10, language: "JavaScript", html_url: "https://github.com/octocat/alpha", description: "First" },
  { name: "beta", stargazers_count: 250, forks_count: 20, language: "Python", html_url: "https://github.com/octocat/beta", description: "Second" },
  { name: "gamma", stargazers_count: 50, forks_count: 5, language: "JavaScript", html_url: "https://github.com/octocat/gamma", description: "" },
  { name: "delta", stargazers_count: 0, forks_count: 0, language: null, html_url: "https://github.com/octocat/delta", description: "" },
];

const NOW = new Date("2024-01-01T00:00:00Z");

test("summarizeProfile computes star and fork totals", () => {
  const stats = summarizeProfile(fixtureUser, fixtureRepos, NOW);
  assert.equal(stats.totalStars, 400);
  assert.equal(stats.totalForks, 35);
  assert.equal(stats.repoCount, 4);
});

test("summarizeProfile copies identity fields with fallbacks", () => {
  const stats = summarizeProfile(fixtureUser, fixtureRepos, NOW);
  assert.equal(stats.login, "octocat");
  assert.equal(stats.name, "The Octocat");
  assert.equal(stats.followers, 12000);
  assert.equal(stats.publicRepos, 4);

  const nameless = summarizeProfile({ login: "ghost" }, [], NOW);
  assert.equal(nameless.name, "ghost");
  assert.equal(nameless.bio, "");
});

test("summarizeProfile ranks languages by repo count, ignoring null", () => {
  const stats = summarizeProfile(fixtureUser, fixtureRepos, NOW);
  assert.deepEqual(
    stats.topLanguages.map((entry) => entry.language),
    ["JavaScript", "Python"]
  );
  assert.equal(stats.topLanguages[0].count, 2);
  assert.equal(stats.topLanguages[0].percent, 67);
  assert.equal(stats.topLanguages[1].percent, 33);
});

test("summarizeProfile finds the most-starred repo", () => {
  const stats = summarizeProfile(fixtureUser, fixtureRepos, NOW);
  assert.equal(stats.mostStarredRepo.name, "beta");
  assert.equal(stats.mostStarredRepo.stars, 250);

  const empty = summarizeProfile(fixtureUser, [], NOW);
  assert.equal(empty.mostStarredRepo, null);
  assert.deepEqual(empty.topLanguages, []);
});

test("summarizeProfile computes account age from created_at", () => {
  const stats = summarizeProfile(fixtureUser, fixtureRepos, NOW);
  assert.equal(stats.accountAgeDays, 1461);
  assert.equal(stats.accountAgeYears, 4);

  const noDate = summarizeProfile({ login: "x" }, [], NOW);
  assert.equal(noDate.accountAgeDays, null);
});

test("summarizeProfile tolerates malformed input", () => {
  const stats = summarizeProfile(null, null, NOW);
  assert.equal(stats.totalStars, 0);
  assert.equal(stats.login, "");
  assert.deepEqual(stats.topLanguages, []);
});

test("formatNumber compacts large numbers", () => {
  assert.equal(formatNumber(999), "999");
  assert.equal(formatNumber(1200), "1.2k");
  assert.equal(formatNumber(12000), "12k");
  assert.equal(formatNumber(3400000), "3.4M");
  assert.equal(formatNumber(undefined), "0");
});

test("formatCardData produces display-ready strings", () => {
  const card = formatCardData(summarizeProfile(fixtureUser, fixtureRepos, NOW));
  assert.equal(card.title, "The Octocat");
  assert.equal(card.handle, "@octocat");
  assert.equal(card.accountAge, "4 yr");
  assert.deepEqual(
    card.stats.map((stat) => stat.label),
    ["Followers", "Following", "Public repos", "Total stars"]
  );
  assert.equal(card.stats[0].value, "12k");
  assert.equal(card.mostStarred.label, "beta ★ 250");
  assert.match(card.shareText, /@octocat/);
  assert.match(card.shareText, /400 stars/);
});

test("buildSampleData returns MrVempiree's REAL numbers, verified 2026-12-02", () => {
  const { user, repos } = buildSampleData();
  assert.equal(user.login, "MrVempiree");
  assert.equal(user.name, "Lavish Gangwar");
  assert.equal(user.followers, 1);
  assert.equal(user.following, 1);
  assert.equal(user.public_repos, 40);
  assert.equal(user.created_at, "2026-05-29T00:00:00Z");
  assert.equal(repos.length, 40);
  for (const repo of repos) {
    assert.equal(typeof repo.name, "string");
    assert.equal(typeof repo.stargazers_count, "number");
  }
  // No invented repos: these never existed on the account.
  const names = repos.map((r) => r.name);
  for (const invented of ["night-owl", "crimson-ui", "crypt-notes"]) {
    assert.ok(!names.includes(invented), `${invented} must not appear in the sample`);
  }

  const stats = summarizeProfile(user, repos, NOW);
  // Single source of truth: the expected total is derived from the sample
  // data itself, so summarizeProfile's math can never drift from the data.
  const expectedStars = repos.reduce((sum, r) => sum + r.stargazers_count, 0);
  assert.equal(stats.totalStars, expectedStars);
  // Pinned live value, verified 2026-12-02 against the real account
  // (Aureluis-Ai 2 + 36 repos at 1 + 3 repos at 0). If a repo gains a star,
  // update the data in app.js buildSampleData() AND this number together —
  // the test fails loudly until both agree.
  assert.equal(stats.totalStars, 38);
  // Pin WHICH repos are at zero, so one repo gaining a star cannot hide
  // behind a compensating error elsewhere in the list.
  assert.deepEqual(
    repos.filter((r) => r.stargazers_count === 0).map((r) => r.name).sort(),
    ["ClipForge", "agentflow", "log-audit"]
  );
  assert.equal(stats.totalForks, 1); // only web-security-labs has a fork
  assert.equal(stats.mostStarredRepo.name, "Aureluis-Ai");
  assert.equal(stats.mostStarredRepo.stars, 2);
  assert.equal(stats.topLanguages[0].language, "Python"); // 21 Python vs 14 JavaScript
  assert.equal(stats.publicRepos, 40);

  const card = formatCardData(stats);
  assert.equal(card.handle, "@MrVempiree");
  assert.ok(card.languages.length > 0);
});

test("fetchProfile pages through repos beyond 100 (Link rel=next)", async () => {
  const page1 = [
    { name: "a", stargazers_count: 1, forks_count: 0, language: "Python", html_url: "", description: "" },
  ];
  const page2 = [
    { name: "b", stargazers_count: 2, forks_count: 0, language: "JavaScript", html_url: "", description: "" },
  ];
  const calls = [];
  const stubFetch = async (url) => {
    calls.push(url);
    if (url === "https://api.github.com/users/octocat") {
      return { status: 200, ok: true, json: async () => fixtureUser };
    }
    if (url === "https://api.github.com/users/octocat/repos?per_page=100") {
      return {
        status: 200,
        ok: true,
        headers: {
          get: (name) =>
            name.toLowerCase() === "link"
              ? '<https://api.github.com/users/octocat/repos?per_page=100&page=2>; rel="next", <https://api.github.com/users/octocat/repos?per_page=100&page=2>; rel="last"'
              : null,
        },
        json: async () => page1,
      };
    }
    if (url === "https://api.github.com/users/octocat/repos?per_page=100&page=2") {
      return { status: 200, ok: true, headers: { get: () => null }, json: async () => page2 };
    }
    throw new Error(`unexpected URL ${url}`);
  };
  const { user, repos } = await fetchProfile("octocat", stubFetch);
  assert.equal(user.login, "octocat");
  assert.deepEqual(
    repos.map((r) => r.name),
    ["a", "b"]
  );
  assert.equal(calls.length, 3);
});

test("fetchProfile throws instead of silently returning empty repos", async () => {
  const stubFetch = async (url) => {
    if (url === "https://api.github.com/users/octocat") {
      return { status: 200, ok: true, json: async () => fixtureUser };
    }
    return { status: 403, ok: false, json: async () => ({ message: "API rate limit exceeded" }) };
  };
  await assert.rejects(() => fetchProfile("octocat", stubFetch), /HTTP 403/);
});

test("nextPageUrl parses rel=next from a Link header", () => {
  assert.equal(
    nextPageUrl(
      '<https://api.github.com/users/octocat/repos?per_page=100&page=2>; rel="next", <https://api.github.com/users/octocat/repos?per_page=100&page=2>; rel="last"'
    ),
    "https://api.github.com/users/octocat/repos?per_page=100&page=2"
  );
  assert.equal(nextPageUrl('<https://api.github.com/x>; rel="last"'), null);
  assert.equal(nextPageUrl(null), null);
});

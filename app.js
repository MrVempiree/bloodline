// bloodline — GitHub profile card generator
// Pure functions are exported for tests; UI wiring only runs in a browser.

const API_BASE = "https://api.github.com/users";

/**
 * Build a stats object from GitHub REST API payloads.
 * @param {object} userJson - GET /users/<name> response
 * @param {Array} reposJson - GET /users/<name>/repos response
 * @param {Date} [now] - injectable clock for deterministic tests
 */
export function summarizeProfile(userJson, reposJson, now = new Date()) {
  const user = userJson && typeof userJson === "object" ? userJson : {};
  const repos = Array.isArray(reposJson) ? reposJson : [];

  const totalStars = repos.reduce(
    (sum, repo) => sum + (Number(repo?.stargazers_count) || 0),
    0
  );
  const totalForks = repos.reduce(
    (sum, repo) => sum + (Number(repo?.forks_count) || 0),
    0
  );

  // Language ranking: count repos per language, ignore null/empty.
  const languageCounts = new Map();
  for (const repo of repos) {
    const language = repo?.language;
    if (typeof language === "string" && language.trim() !== "") {
      languageCounts.set(language, (languageCounts.get(language) || 0) + 1);
    }
  }
  const languageTotal = [...languageCounts.values()].reduce((a, b) => a + b, 0);
  const topLanguages = [...languageCounts.entries()]
    .map(([language, count]) => ({
      language,
      count,
      percent: languageTotal > 0 ? Math.round((count / languageTotal) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language))
    .slice(0, 5);

  let mostStarredRepo = null;
  for (const repo of repos) {
    const stars = Number(repo?.stargazers_count) || 0;
    if (!mostStarredRepo || stars > mostStarredRepo.stars) {
      mostStarredRepo = {
        name: repo?.name ?? "",
        stars,
        url: repo?.html_url ?? "",
        description: repo?.description ?? "",
      };
    }
  }
  // With no repos the loop above never sets mostStarredRepo, so it stays
  // null on its own — no extra guard needed here.

  const createdAt = user.created_at ? new Date(user.created_at) : null;
  let accountAgeDays = null;
  let accountAgeYears = null;
  if (createdAt && !Number.isNaN(createdAt.getTime())) {
    accountAgeDays = Math.max(
      0,
      Math.floor((now.getTime() - createdAt.getTime()) / 86400000)
    );
    accountAgeYears = Math.round((accountAgeDays / 365.25) * 10) / 10;
  }

  return {
    login: user.login ?? "",
    name: user.name || user.login || "",
    bio: user.bio ?? "",
    avatarUrl: user.avatar_url ?? "",
    profileUrl: user.html_url ?? "",
    followers: Number(user.followers) || 0,
    following: Number(user.following) || 0,
    publicRepos:
      typeof user.public_repos === "number" ? user.public_repos : repos.length,
    repoCount: repos.length,
    totalStars,
    totalForks,
    topLanguages,
    mostStarredRepo,
    createdAt: user.created_at ?? null,
    accountAgeDays,
    accountAgeYears,
  };
}

/** Compact number formatting: 999 -> "999", 1200 -> "1.2k", 3400000 -> "3.4M". */
export function formatNumber(value) {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

/**
 * Turn a stats object into display-ready card data (strings only, no DOM).
 */
export function formatCardData(stats) {
  const s = stats && typeof stats === "object" ? stats : {};
  const years = s.accountAgeYears;
  let accountAge = "Unknown";
  if (typeof years === "number") {
    if (years < 1) {
      const months = Math.max(1, Math.round((s.accountAgeDays ?? 0) / 30.44));
      accountAge = `${months} mo`;
    } else {
      accountAge = `${years} yr`;
    }
  }

  const joined = s.createdAt
    ? new Date(s.createdAt).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
      })
    : "";

  return {
    title: s.name || s.login || "Unknown",
    handle: s.login ? `@${s.login}` : "",
    bio: s.bio || "No bio on GitHub.",
    avatarUrl: s.avatarUrl || "",
    profileUrl: s.profileUrl || "",
    accountAge,
    joined,
    stats: [
      { label: "Followers", value: formatNumber(s.followers) },
      { label: "Following", value: formatNumber(s.following) },
      { label: "Public repos", value: formatNumber(s.publicRepos) },
      { label: "Total stars", value: formatNumber(s.totalStars) },
    ],
    languages: (s.topLanguages || []).map((entry) => ({
      language: entry.language,
      count: entry.count,
      percent: entry.percent,
      label: `${entry.language} · ${entry.percent}%`,
    })),
    mostStarred: s.mostStarredRepo
      ? {
          name: s.mostStarredRepo.name,
          stars: formatNumber(s.mostStarredRepo.stars),
          url: s.mostStarredRepo.url,
          description: s.mostStarredRepo.description || "",
          label: `${s.mostStarredRepo.name} ★ ${formatNumber(s.mostStarredRepo.stars)}`,
        }
      : null,
    shareText: `${s.name || s.login} (@${s.login}) — ${formatNumber(s.followers)} followers · ${formatNumber(s.publicRepos)} repos · ${formatNumber(s.totalStars)} stars on GitHub`,
  };
}

/**
 * Built-in sample payload (MrVempiree) for offline / rate-limit mode.
 * Returns raw { user, repos } so it flows through the same pipeline.
 *
 * These are Lavish's REAL account numbers, verified 2026-12-02: account
 * created 2026-05-29, 1 follower, 1 following, 40 public repositories,
 * 35 public stars in total (Aureluis-Ai has 2; ClipForge, agentflow,
 * prompt-bench, prompt-shield, log-audit and fang-sast have 0; every other
 * public repo has exactly 1, including the six December repos). The repo
 * list below is the full public list
 * — no invented repos, no invented star counts. (XXS-AUTOMATION,
 * ValnScanner, MyWeb and Shopify_api were deleted 2026-11-30 and are
 * deliberately absent.) Fork counts: web-security-labs is the only repo
 * with a fork (1); the rest have 0. Languages are the repos' primary
 * languages where known, null where not verified.
 * Keep this in sync with the live account; a stale sample is a wrong one.
 */
export function buildSampleData() {
  const repo = (name, stars, language, description) => ({
    name,
    stargazers_count: stars,
    forks_count: name === "web-security-labs" ? 1 : 0,
    language,
    html_url: `https://github.com/MrVempiree/${name}`,
    description,
  });
  return {
    user: {
      login: "MrVempiree",
      name: "Lavish Gangwar",
      bio: "Cybersecurity Researcher | Web Pentester | OWASP Top 10 | Security Automation | Open to Remote",
      avatar_url: "https://github.com/MrVempiree.png",
      html_url: "https://github.com/MrVempiree",
      followers: 1,
      following: 1,
      public_repos: 40,
      created_at: "2026-05-29T00:00:00Z",
    },
    repos: [
      repo("Aureluis-Ai", 2, "TypeScript", "Self-hosted Telegram AI assistant"),
      repo("web-security-labs", 1, "TypeScript", "Reproducible web security labs"),
      repo("cors-hunter", 1, "Python", "CORS misconfiguration scanner"),
      repo("takeover-check", 1, "Python", "Subdomain takeover checker"),
      repo("vulnledger", 1, "TypeScript", "Self-hostable vulnerability findings platform"),
      repo("crypt-share", 1, "JavaScript", "Client-side encrypted note sharing"),
      repo("shadow-qr", 1, "JavaScript", "Browser QR generator + decoder"),
      repo("nightcrawl", 1, "JavaScript", "Recon checklist planner for authorised testing"),
      repo("nightnotes", 1, "Python", "Full-stack notes app"),
      repo("portfolio", 1, "HTML", "Personal portfolio website"),
      repo("crypt-cipher", 1, "JavaScript", "Cipher playground with frequency analysis"),
      repo("vamp-pomodoro", 1, "JavaScript", "Vampire-themed Pomodoro focus timer"),
      repo("MrVempiree", 1, null, "GitHub profile README"),
      repo("fang-scan", 1, "JavaScript", "Browser security-headers checker"),
      repo("moonlit-md", 1, "JavaScript", "Markdown editor with live preview"),
      repo("fang-jwt", 1, "JavaScript", "Client-side JWT inspector"),
      repo("crimson-recon", 1, "Python", "Offline attack-surface review"),
      repo("crypt-keeper", 1, "JavaScript", "Password strength analyser + secure generator"),
      repo("vamp-bot", 1, "Python", "Platform-agnostic chat-bot framework"),
      repo("fang-bounty", 1, "Python", "Offline bug-bounty workflow toolkit"),
      repo("grave-dns", 1, "JavaScript", "Client-side DNS security analyser"),
      repo("vamp-vault", 1, "JavaScript", "Client-side encrypted notes vault"),
      repo("wp-cve-hunter", 1, "Python", "WordPress CVE fingerprinter (fork)"),
      repo("nightwatch", 1, "Python", "Full-stack uptime monitor"),
      repo("ClipForge", 0, "Python", "AI agent skill: long video to short clips"),
      repo("bat-signal", 1, "JavaScript", "Uptime/status dashboard"),
      repo("mcp-shield", 1, "Python", "MCP-server security auditor (fork)"),
      repo("bloodline", 1, "JavaScript", "GitHub profile stats card generator"),
      repo("Vclipper", 1, "JavaScript", "Local-first browser video clipper & editor"),
      repo("agentflow", 0, "Python", "YAML-defined AI agent workflow runner"),
      repo("prompt-bench", 0, "Python", "Prompt testing & evaluation harness with scored outputs"),
      repo("prompt-shield", 0, "Python", "Prompt-injection & jailbreak testing toolkit for LLM apps (42 probes)"),
      repo("log-audit", 0, "Python", "Security audit tool for SSH auth, sudo and web access logs"),
      repo("fang-sast", 0, "Python", "Zero-dependency static security scanner (SAST-lite) for Python and JavaScript/TypeScript"),
      repo("bundle-secrets", 1, "Python", "JS-bundle secret scanner — proves which secrets the app actually uses"),
      repo("mcp-vuln-scan", 1, "Python", "MCP server security scanner (stdio + HTTP/SSE)"),
      repo("jailbreak-harness", 1, "Python", "LLM jailbreak and red-team testing harness"),
      repo("api-bola-scan", 1, "Python", "BOLA/IDOR and broken-access-control tester for APIs"),
      repo("tlsgrade", 1, "Python", "TLS and security-headers grader (A–F)"),
      repo("bounty-recon-kit", 1, "Python", "Bug-bounty recon pipeline — subdomains, live hosts, tech detection"),
    ],
  };
}

// ---------------------------------------------------------------------------
// Browser UI (guarded — importing this module in Node has no side effects)
// ---------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Parse a GitHub-style `Link` header and return the URL tagged rel="next",
 * or null when there is no next page.
 */
export function nextPageUrl(linkHeader) {
  if (typeof linkHeader !== "string") return null;
  for (const part of linkHeader.split(",")) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/);
    if (match) return match[1];
  }
  return null;
}

export async function fetchProfile(username, fetchImpl = fetch) {
  const encoded = encodeURIComponent(username);
  const userResponse = await fetchImpl(`${API_BASE}/${encoded}`);
  if (userResponse.status === 404) {
    throw new Error(`GitHub user "${username}" was not found.`);
  }
  if (userResponse.status === 403 || userResponse.status === 429) {
    throw new Error("GitHub API rate limit reached. Try the sample card, or retry in a few minutes.");
  }
  if (!userResponse.ok) {
    throw new Error(`GitHub API error (HTTP ${userResponse.status}).`);
  }
  const user = await userResponse.json();
  // Page through /repos (100 per page): a single page silently drops every
  // repo past the first 100 for large profiles. A failed repos page throws
  // instead of rendering zeroed stats as if they were true.
  const repos = [];
  let url = `${API_BASE}/${encoded}/repos?per_page=100`;
  while (url) {
    const reposResponse = await fetchImpl(url);
    if (!reposResponse.ok) {
      throw new Error(`GitHub API error (HTTP ${reposResponse.status}).`);
    }
    const page = await reposResponse.json();
    if (Array.isArray(page)) repos.push(...page);
    url = nextPageUrl(reposResponse.headers?.get?.("Link") ?? null);
  }
  return { user, repos };
}

function renderCard(card) {
  const statsHtml = card.stats
    .map(
      (stat) => `
        <div class="stat">
          <span class="stat-value">${escapeHtml(stat.value)}</span>
          <span class="stat-label">${escapeHtml(stat.label)}</span>
        </div>`
    )
    .join("");

  const languagesHtml =
    card.languages.length > 0
      ? card.languages
          .map(
            (entry) => `
              <li>
                <span>${escapeHtml(entry.language)}</span>
                <span class="lang-bar"><span style="width:${entry.percent}%"></span></span>
                <span>${entry.percent}%</span>
              </li>`
          )
          .join("") + `<li class="muted">Share by repo count, not code size.</li>`
      : `<li class="muted">No language data yet.</li>`;

  const starredHtml = card.mostStarred
    ? `<p class="starred">Most-starred: <a href="${escapeHtml(card.mostStarred.url)}" target="_blank" rel="noreferrer">${escapeHtml(card.mostStarred.name)}</a> ★ ${escapeHtml(card.mostStarred.stars)}</p>`
    : "";

  return `
    <div class="card-head">
      <img class="avatar" src="${escapeHtml(card.avatarUrl)}" alt="Avatar of ${escapeHtml(card.title)}" width="88" height="88" />
      <div>
        <h2>${escapeHtml(card.title)}</h2>
        <p class="handle">${escapeHtml(card.handle)}</p>
        <p class="joined">On GitHub for ${escapeHtml(card.accountAge)}${card.joined ? ` · since ${escapeHtml(card.joined)}` : ""}</p>
      </div>
    </div>
    <p class="bio">${escapeHtml(card.bio)}</p>
    <div class="stats">${statsHtml}</div>
    <h3>Top languages</h3>
    <ul class="languages">${languagesHtml}</ul>
    ${starredHtml}
    <div class="card-actions">
      <a class="btn btn-ghost" href="${escapeHtml(card.profileUrl)}" target="_blank" rel="noreferrer">View on GitHub</a>
      <button class="btn btn-ghost" type="button" id="copy-share">Copy share text</button>
    </div>`;
}

if (typeof document !== "undefined") {
  const form = document.querySelector("#lookup-form");
  const input = document.querySelector("#username");
  const status = document.querySelector("#status");
  const cardEl = document.querySelector("#card");
  const sampleBtn = document.querySelector("#sample-btn");

  const showCard = (user, repos, note) => {
    const card = formatCardData(summarizeProfile(user, repos));
    cardEl.innerHTML = renderCard(card);
    cardEl.hidden = false;
    status.textContent = note || "";
    const copyBtn = cardEl.querySelector("#copy-share");
    copyBtn?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(card.shareText);
        status.textContent = "Share text copied to clipboard.";
      } catch {
        status.textContent = card.shareText;
      }
    });
  };

  const showSample = () => {
    const { user, repos } = buildSampleData();
    showCard(user, repos, "Showing the built-in sample card (MrVempiree).");
  };

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = input.value.trim().replace(/^@/, "");
    if (!username) {
      status.textContent = "Enter a GitHub username first.";
      return;
    }
    status.textContent = `Fetching @${username} from GitHub…`;
    cardEl.hidden = true;
    try {
      const { user, repos } = await fetchProfile(username);
      showCard(user, repos, "");
    } catch (error) {
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      status.textContent = `${offline ? "You appear to be offline. " : ""}${error.message} You can view the built-in sample card instead.`;
      cardEl.hidden = true;
    }
  });

  sampleBtn?.addEventListener("click", showSample);
}

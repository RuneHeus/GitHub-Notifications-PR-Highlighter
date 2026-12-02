const FRAGMENT = `fragment F on PullRequest {
  state merged isDraft baseRefName headRefName body
  repository { defaultBranchRef { name } }
  author { login }
  latestOpinionatedReviews(first: 20) { nodes { state submittedAt author { login __typename } } }
  reviews(states: COMMENTED, last: 20) { nodes { submittedAt author { login __typename } } }
  comments(last: 20) { nodes { createdAt author { login __typename } } }
  commits(last: 1) { nodes { commit { committedDate } } }
  reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } } } }
}`;

const cache = new Map(); // "owner/repo#123" -> { key, who }, kept until page reload
let failed = null; // stop calling the API after an error until the token changes
let busy = false, again = false, timer = null;
let settings = {};
const settingsReady = chrome.storage.local.get('settings').then(r => { settings = r.settings || {}; });

function findRows() {
  // shortcut: depends on GitHub's notification markup; update the selectors if GitHub changes it.
  return [...document.querySelectorAll('.notifications-list-item')].map(li => {
    const a = li.querySelector('a[href*="/pull/"]');
    const m = a?.getAttribute('href').match(/^(?:https:\/\/github\.com)?\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/);
    return m && { li, a, owner: m[1], repo: m[2], number: Number(m[3]), key: `${m[1]}/${m[2]}#${m[3]}` };
  }).filter(Boolean);
}

async function fetchCategories(prs) {
  const { token } = await chrome.storage.local.get('token');
  if (!token) throw new Error('Add a GitHub token in the extension options to colour PR notifications.');
  const parts = prs.map((p, i) =>
    `p${i}: repository(owner: ${JSON.stringify(p.owner)}, name: ${JSON.stringify(p.repo)}) { pullRequest(number: ${p.number}) { ...F } }`);
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `query { viewer { login } ${parts.join('\n')} } ${FRAGMENT}` }),
  });
  if (!res.ok) throw new Error(`GitHub API returned ${res.status}. Check the token in the extension options.`);
  const { data, errors } = await res.json();
  if (!data) throw new Error(errors?.[0]?.message || 'GitHub API returned no data.');
  prs.forEach((p, i) => {
    const pr = data[`p${i}`]?.pullRequest; // null when the token can't see that repo
    cache.set(p.key, pr && {
      ...categorize(pr, data.viewer.login),
      base: pr.baseRefName, head: pr.headRefName, trunk: pr.repository.defaultBranchRef?.name,
      dependsOn: dependsOn(pr.body, `${p.owner}/${p.repo}`),
    });
  });
}

function paint({ li, a }, cat) {
  if (!cat) return;
  const { key, who } = cat;
  const s = { ...CATEGORIES[key], enabled: true, ...settings[key] };
  const text = who.length ? `${s.label} (${who.join(', ')})` : s.label;
  const sig = s.enabled ? `${key}|${s.color}|${text}` : 'off';
  if (li.dataset.ghncSig === sig) return; // already painted with these settings
  li.dataset.ghncSig = sig;
  li.querySelector('.ghnc-badge')?.remove();
  if (!s.enabled) {
    li.classList.remove('ghnc');
    delete li.dataset.ghnc;
    return;
  }
  li.dataset.ghnc = key;
  li.classList.add('ghnc');
  li.style.setProperty('--ghnc', s.color);
  const badge = document.createElement('span');
  badge.className = 'ghnc-badge';
  badge.textContent = text;
  (li.querySelector('.markdown-title') || a).append(badge);
}

// Moves stacked PRs right under the PR they build on, indents them, labels them and frames
// each PR together with everything stacked on it.
function stack(rows) {
  const items = rows.filter(r => cache.get(r.key)).map(r => ({ row: r, ...cache.get(r.key), key: r.key, repo: `${r.owner}/${r.repo}` })); // after the spread: the cache's own `key` is the category
  // "#42" in the same repo, "repo#42" for the same owner, else "owner/repo#42"
  const short = (item, key) => key.startsWith(`${item.repo}#`) ? key.slice(item.repo.length)
    : key.startsWith(`${item.row.owner}/`) ? key.slice(item.row.owner.length + 1) : key;
  let prev = null;
  const links = [];
  const tree = stackTree(items);
  for (const [i, { item, depth, parent }] of tree.entries()) {
    const li = item.row.li;
    let text = null, viaBranch = false;
    if (depth > 0) {
      if (prev.nextElementSibling !== li) prev.after(li);
      viaBranch = parent.repo === item.repo && parent.head === item.base;
      links.push([li, parent.row.li]);
      text = `↳ ${viaBranch ? 'stacked on' : 'depends on'} ${short(item, parent.key)}`;
    } else if (item.base !== item.trunk) {
      // shortcut: parent PR not on this page, so only its branch name is known.
      text = `↳ stacked on ${item.base}`;
    } else if (item.dependsOn.length) {
      text = `↳ depends on ${short(item, item.dependsOn[0])}`;
    }
    prev = li;
    li.classList.toggle('ghnc-stacked', depth > 0);
    li.classList.toggle('ghnc-depends', depth > 0 && !viaBranch);
    const nextInGroup = tree[i + 1]?.depth > 0;
    li.classList.toggle('ghnc-group', depth > 0 || nextInGroup);
    li.classList.toggle('ghnc-group-start', depth === 0 && nextInGroup);
    li.classList.toggle('ghnc-group-end', (depth > 0 || nextInGroup) && !nextInGroup);
    li.style.setProperty('--ghnc-depth', depth);
    const old = li.querySelector('.ghnc-stack');
    if (old?.textContent === text) continue;
    old?.remove();
    if (!text) continue;
    const badge = document.createElement('span');
    badge.className = 'ghnc-stack';
    badge.textContent = text;
    (li.querySelector('.markdown-title') || item.row.a).prepend(badge);
  }
  // After all moves: how far each row's connecting line must reach up to its parent's row.
  // shortcut: measured only when stack() runs; a resize that rewraps rows can misalign it until the next run.
  for (const [li, p] of links) li.style.setProperty('--ghnc-reach', `${li.offsetTop - p.offsetTop - p.offsetHeight}px`);
}

function showBanner(text) {
  let el = document.getElementById('ghnc-banner');
  if (!text) return el?.remove();
  if (!el) {
    el = document.createElement('div');
    el.id = 'ghnc-banner';
    (document.querySelector('main') || document.body).prepend(el);
  }
  el.textContent = `GitHub Notification Categoriser: ${text}`;
}

async function run() {
  if (!location.pathname.startsWith('/notifications')) return;
  await settingsReady;
  const rows = findRows();
  const missing = [...new Map(rows.filter(r => !cache.has(r.key)).map(r => [r.key, r])).values()];
  if (missing.length && !failed) {
    try { await fetchCategories(missing); showBanner(null); }
    catch (e) { failed = e.message; }
  }
  if (failed) showBanner(failed);
  rows.forEach(r => paint(r, cache.get(r.key)));
  stack(rows);
}

async function schedule() {
  if (busy) { again = true; return; }
  busy = true;
  try { await run(); } finally {
    busy = false;
    if (again) { again = false; schedule(); }
  }
}

// GitHub swaps pages without reloading, so watch the DOM instead of running once.
new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(schedule, 200); })
  .observe(document.body, { childList: true, subtree: true });
chrome.storage.onChanged.addListener(changes => {
  if (changes.token && changes.token.newValue !== changes.token.oldValue) { failed = null; cache.clear(); }
  if (changes.settings) settings = changes.settings.newValue || {};
  schedule();
});
schedule();

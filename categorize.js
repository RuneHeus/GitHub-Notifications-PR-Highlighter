// Defaults for each category; users override label, color and enabled in the options page.
const CATEGORIES = {
  'mine-approved':    { desc: 'Your PR, approved',                      label: 'Approved · ready to merge', color: '#2da44e' },
  'mine-changes':     { desc: 'Your PR, changes requested',             label: 'Changes requested',         color: '#cf222e' },
  'mine-commented':   { desc: 'Your PR, comments but no approval',      label: 'Comments · not approved',   color: '#e16f24' },
  'mine-changes-updated':   { desc: 'Your PR, commits pushed after changes were requested', label: 'Updated after changes requested', color: '#bf8700' },
  'mine-commented-updated': { desc: 'Your PR, commits pushed after the last comment', label: 'Updated after comments', color: '#bf8700' },
  'mine-waiting':     { desc: 'Your PR, no feedback yet',               label: 'Waiting for review',        color: '#0969da' },
  'review-requested': { desc: 'Your review is requested',               label: 'Your review is requested',  color: '#8250df' },
  'other-approved':   { desc: "Someone else's PR, approved",            label: 'Approved · not merged',     color: '#1b7c83' },
  'other-changes-me': { desc: "Someone else's PR, you requested changes", label: 'You requested changes',   color: '#d4a72c' },
  'other-changes-me-updated': { desc: "Someone else's PR, commits pushed after you requested changes", label: 'Updated after your change request', color: '#bf8700' },
  'other-commented-me': { desc: "Someone else's PR, you commented and nothing happened since", label: 'You commented', color: '#d4a72c' },
  'other-commented-me-updated': { desc: "Someone else's PR, commits pushed after your comment", label: 'Updated after your comment', color: '#bf8700' },
  'other-changes':    { desc: "Someone else's PR, others requested changes", label: 'Changes requested',      color: '#bf3989' },
  'other-changes-updated': { desc: "Someone else's PR, commits pushed after others requested changes", label: 'Updated after changes requested', color: '#bf8700' },
  'other-open':       { desc: "Someone else's PR, open",                label: 'Open',                      color: '#6e7781' },
  'draft':            { desc: 'Draft PR',                               label: 'Draft',                     color: '#6e7781' },
  'merged':           { desc: 'Merged PR (row is faded)',               label: 'Merged',                    color: '#6e7781' },
  'closed':           { desc: 'Closed PR (row is faded)',               label: 'Closed',                    color: '#6e7781' },
};

// Turns a GraphQL PullRequest (see FRAGMENT in content.js) into { key, who }:
// key is a CATEGORIES key, who lists the people who requested changes (empty otherwise).
function categorize(pr, viewer) {
  const result = (key, who = []) => ({ key, who });
  if (pr.merged) return result('merged');
  if (pr.state === 'CLOSED') return result('closed');
  if (pr.isDraft) return result('draft');

  const author = pr.author?.login;
  const reviews = pr.latestOpinionatedReviews.nodes;
  const changeReviews = reviews.filter(r => r.state === 'CHANGES_REQUESTED');
  const requesters = changeReviews.map(r => r.author?.login ?? 'ghost');
  const changes = requesters.length > 0;
  const approved = !changes && reviews.some(r => r.state === 'APPROVED');
  // Only feedback from someone other than the author counts as a comment.
  const feedback = [...pr.reviews.nodes, ...pr.comments.nodes].filter(n => n.author?.login !== author);
  const commented = feedback.length > 0;

  if (author === viewer) {
    if (changes) return result(updatedAfter(pr, changeReviews) ? 'mine-changes-updated' : 'mine-changes', requesters);
    if (approved) return result('mine-approved');
    if (commented) return result(updatedAfter(pr, feedback) ? 'mine-commented-updated' : 'mine-commented');
    return result('mine-waiting');
  }
  // shortcut: requests to a team you are in don't count, only requests to you personally.
  if (pr.reviewRequests.nodes.some(r => r.requestedReviewer?.login === viewer)) return result('review-requested');
  if (requesters.includes(viewer)) {
    const mine = changeReviews.filter(r => r.author?.login === viewer);
    return result(updatedAfter(pr, mine) ? 'other-changes-me-updated' : 'other-changes-me', requesters.filter(l => l !== viewer));
  }
  const yours = yourCommentState(pr, viewer);
  if (yours) return result(yours);
  if (changes) return result(updatedAfter(pr, changeReviews) ? 'other-changes-updated' : 'other-changes', requesters);
  if (approved) return result('other-approved');
  return result('other-open');
}

// True when the PR's latest commit is newer than every node (reviews or comments).
// shortcut: committedDate is when the commit was made, not pushed; a commit made before the
// feedback but pushed after it won't count. Upgrade to timeline push events if that bites.
function updatedAfter(pr, nodes) {
  return commitTime(pr) > Math.max(...nodes.map(n => Date.parse(n.submittedAt ?? n.createdAt)));
}
const commitTime = pr => Date.parse(pr.commits.nodes[0]?.commit.committedDate); // NaN without commits

// When the viewer's latest action is a comment (not an approval or change request):
// 'other-commented-me-updated' if a commit came after it, 'other-commented-me' if nobody else
// (bots aside) has commented or reviewed since. Otherwise null.
function yourCommentState(pr, viewer) {
  const activity = [
    ...pr.latestOpinionatedReviews.nodes.map(r => ({ who: r.author, at: r.submittedAt, state: r.state })),
    ...pr.reviews.nodes.map(r => ({ who: r.author, at: r.submittedAt, state: 'COMMENTED' })),
    ...pr.comments.nodes.map(c => ({ who: c.author, at: c.createdAt, state: 'COMMENTED' })),
  ].map(a => ({ ...a, at: Date.parse(a.at) }));

  const last = activity.filter(a => a.who?.login === viewer).sort((x, y) => y.at - x.at)[0];
  if (!last || last.state !== 'COMMENTED') return null;
  if (commitTime(pr) > last.at) return 'other-commented-me-updated';
  const othersSince = activity.some(a => a.who?.login !== viewer && a.who?.__typename !== 'Bot' && a.at > last.at);
  return othersSince ? null : 'other-commented-me';
}

// PRs named after "depends on" in a PR description, as "owner/repo#123" keys.
// Accepts "#123", "owner/repo#123" and full PR links; repo is the PR's own "owner/repo".
// shortcut: only the PR right after each "depends on" counts, not a list like "#1, #2".
function dependsOn(body, repo) {
  const re = /depends[ -]on:?\s*(?:https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)|([\w.-]+\/[\w.-]+)?#(\d+))/gi;
  return [...(body || '').matchAll(re)].map(m => `${m[1] || m[3] || repo}#${m[2] || m[4]}`);
}

// Orders PRs into stacks: a PR goes right after its parent, which is the listed PR whose head
// branch is its base branch (same repo), or else the first listed PR it "depends on".
// items: [{ key, repo, base, head, dependsOn, ... }] in page order.
// Returns [{ item, depth, parent }] with each root followed by its descendants, depth-first.
function stackTree(items) {
  const byHead = new Map(items.map(i => [`${i.repo}:${i.head}`, i]));
  const byKey = new Map(items.map(i => [i.key, i]));
  const children = new Map();
  const roots = [];
  for (const i of items) {
    const p = byHead.get(`${i.repo}:${i.base}`) || (i.dependsOn || []).map(k => byKey.get(k)).find(Boolean);
    if (p && p !== i) children.set(p, [...(children.get(p) || []), i]);
    else roots.push(i);
  }
  const out = [];
  const visit = (item, depth, parent) => {
    out.push({ item, depth, parent });
    (children.get(item) || []).forEach(c => visit(c, depth + 1, item));
  };
  roots.forEach(r => visit(r, 0, null)); // PRs in a branch cycle have no root and are left out
  return out;
}

if (typeof module !== 'undefined') module.exports = { categorize, CATEGORIES, stackTree, dependsOn };

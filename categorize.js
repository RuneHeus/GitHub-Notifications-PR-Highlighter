// Defaults for each category; users override label, color and enabled in the options page.
const CATEGORIES = {
  'mine-approved':    { desc: 'Your PR, approved',                      label: 'Approved · ready to merge', color: '#2da44e' },
  'mine-changes':     { desc: 'Your PR, changes requested',             label: 'Changes requested',         color: '#cf222e' },
  'mine-commented':   { desc: 'Your PR, comments but no approval',      label: 'Comments · not approved',   color: '#e16f24' },
  'mine-updated':     { desc: 'Your PR, commits pushed after the last comment', label: 'Updated after comments', color: '#bf8700' },
  'mine-waiting':     { desc: 'Your PR, no feedback yet',               label: 'Waiting for review',        color: '#0969da' },
  'review-requested': { desc: 'Your review is requested',               label: 'Your review is requested',  color: '#8250df' },
  'other-approved':   { desc: "Someone else's PR, approved",            label: 'Approved · not merged',     color: '#1b7c83' },
  'other-changes-me': { desc: "Someone else's PR, you requested changes", label: 'You requested changes',   color: '#d4a72c' },
  'other-commented-me': { desc: "Someone else's PR, you commented and nothing happened since", label: 'You commented', color: '#d4a72c' },
  'other-changes':    { desc: "Someone else's PR, others requested changes", label: 'Changes requested',      color: '#bf3989' },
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
  const requesters = reviews.filter(r => r.state === 'CHANGES_REQUESTED').map(r => r.author?.login ?? 'ghost');
  const changes = requesters.length > 0;
  const approved = !changes && reviews.some(r => r.state === 'APPROVED');
  // Only feedback from someone other than the author counts as a comment.
  const feedback = [...pr.reviews.nodes, ...pr.comments.nodes].filter(n => n.author?.login !== author);
  const commented = feedback.length > 0;

  if (author === viewer) {
    if (changes) return result('mine-changes', requesters);
    if (approved) return result('mine-approved');
    if (commented) {
      // shortcut: same committedDate caveat as youCommentedLast below.
      const lastFeedback = Math.max(...feedback.map(n => Date.parse(n.submittedAt ?? n.createdAt)));
      const commitAt = Date.parse(pr.commits.nodes[0]?.commit.committedDate);
      return result(commitAt > lastFeedback ? 'mine-updated' : 'mine-commented');
    }
    return result('mine-waiting');
  }
  // shortcut: requests to a team you are in don't count, only requests to you personally.
  if (pr.reviewRequests.nodes.some(r => r.requestedReviewer?.login === viewer)) return result('review-requested');
  if (requesters.includes(viewer)) return result('other-changes-me', requesters.filter(l => l !== viewer));
  if (youCommentedLast(pr, viewer)) return result('other-commented-me');
  if (changes) return result('other-changes', requesters);
  if (approved) return result('other-approved');
  return result('other-open');
}

// True when the viewer's latest action is a comment (not an approval) and since then
// nobody else (bots aside) has commented or reviewed and no commit has been made.
function youCommentedLast(pr, viewer) {
  const activity = [
    ...pr.latestOpinionatedReviews.nodes.map(r => ({ who: r.author, at: r.submittedAt, state: r.state })),
    ...pr.reviews.nodes.map(r => ({ who: r.author, at: r.submittedAt, state: 'COMMENTED' })),
    ...pr.comments.nodes.map(c => ({ who: c.author, at: c.createdAt, state: 'COMMENTED' })),
  ].map(a => ({ ...a, at: Date.parse(a.at) }));

  const last = activity.filter(a => a.who?.login === viewer).sort((x, y) => y.at - x.at)[0];
  if (!last || last.state !== 'COMMENTED') return false;
  // shortcut: committedDate is when the commit was made, not pushed; a commit made before your
  // comment but pushed after it won't count. Upgrade to timeline push events if that bites.
  const commitAt = Date.parse(pr.commits.nodes[0]?.commit.committedDate);
  if (commitAt > last.at) return false;
  return !activity.some(a => a.who?.login !== viewer && a.who?.__typename !== 'Bot' && a.at > last.at);
}

// Orders PRs into stacks: a PR whose base branch is another listed PR's head branch (same repo)
// goes right after it. items: [{ repo, base, head, ... }] in page order.
// Returns [{ item, depth, parent }] with each root followed by its descendants, depth-first.
function stackTree(items) {
  const byHead = new Map(items.map(i => [`${i.repo}:${i.head}`, i]));
  const children = new Map();
  const roots = [];
  for (const i of items) {
    const p = byHead.get(`${i.repo}:${i.base}`);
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

if (typeof module !== 'undefined') module.exports = { categorize, CATEGORIES, stackTree };

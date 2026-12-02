// Run with: node categorize.test.js
const assert = require('assert');
const { categorize, CATEGORIES, stackTree, dependsOn } = require('./categorize');

const pr = (o = {}) => ({
  state: 'OPEN', merged: false, isDraft: false, author: { login: 'me' },
  latestOpinionatedReviews: { nodes: [] }, reviews: { nodes: [] }, comments: { nodes: [] },
  reviewRequests: { nodes: [] }, commits: { nodes: [] }, ...o,
});
// reviews('APPROVED', 'CHANGES_REQUESTED:alice') -> reviews by 'x' (default) or the named login
const reviews = (...specs) => ({ latestOpinionatedReviews: { nodes: specs.map(s => {
  const [state, login = 'x'] = s.split(':');
  return { state, author: { login } };
}) } });
const run = (o, viewer = 'me') => {
  const c = categorize(pr(o), viewer);
  assert.ok(CATEGORIES[c.key], `missing defaults for ${c.key}`);
  return c;
};
const key = (o, viewer) => run(o, viewer).key;

assert.equal(key({ merged: true, state: 'MERGED' }), 'merged');
assert.equal(key({ state: 'CLOSED' }), 'closed');
assert.equal(key({ isDraft: true }), 'draft');
assert.equal(key(reviews('APPROVED')), 'mine-approved');
assert.equal(key(reviews('APPROVED', 'CHANGES_REQUESTED')), 'mine-changes');
assert.equal(key({ comments: { nodes: [{ author: { login: 'bob' } }] } }), 'mine-commented');
assert.equal(key({ comments: { nodes: [{ author: { login: 'me' } }] } }), 'mine-waiting'); // own comment doesn't count
assert.equal(key({ reviews: { nodes: [{ author: { login: 'bob' } }] } }), 'mine-commented');
assert.equal(key({ author: { login: 'bob' }, reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] } }), 'review-requested');
assert.equal(key({ author: { login: 'bob' }, ...reviews('APPROVED') }), 'other-approved');
assert.equal(key({ author: { login: 'bob' }, ...reviews('CHANGES_REQUESTED') }), 'other-changes');
assert.equal(key({ author: { login: 'bob' } }), 'other-open');

// who requested changes
assert.deepEqual(run(reviews('CHANGES_REQUESTED:alice', 'APPROVED:bob')).who, ['alice']);
assert.deepEqual(run({ author: { login: 'bob' }, ...reviews('CHANGES_REQUESTED:me') }),
  { key: 'other-changes-me', who: [] });
assert.deepEqual(run({ author: { login: 'bob' }, ...reviews('CHANGES_REQUESTED:me', 'CHANGES_REQUESTED:alice') }),
  { key: 'other-changes-me', who: ['alice'] });
assert.deepEqual(run({ author: { login: 'bob' }, ...reviews('CHANGES_REQUESTED:alice') }),
  { key: 'other-changes', who: ['alice'] });
assert.deepEqual(run({ author: { login: 'bob' }, ...reviews('CHANGES_REQUESTED:me'),
  reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] } }), { key: 'review-requested', who: [] }); // re-requested
assert.deepEqual(run({ author: { login: 'bob' }, latestOpinionatedReviews: { nodes: [{ state: 'CHANGES_REQUESTED', author: null }] } }),
  { key: 'other-changes', who: ['ghost'] });
assert.equal(key({ author: null }), 'other-open'); // deleted (ghost) author

// "You commented" on someone else's PR: only while nothing happened after your comment
const T1 = '2026-12-01T10:00:00Z', T2 = '2026-12-01T11:00:00Z';
const comment = (login, at, type = 'User') => ({ createdAt: at, author: { login, __typename: type } });
const reviewC = (login, at) => ({ submittedAt: at, author: { login, __typename: 'User' } });
const onBob = o => key({ author: { login: 'bob' }, ...o });

assert.equal(onBob({ comments: { nodes: [comment('me', T1)] } }), 'other-commented-me');
assert.equal(onBob({ reviews: { nodes: [reviewC('me', T1)] } }), 'other-commented-me'); // "Comment" review
assert.equal(onBob({ comments: { nodes: [comment('me', T1), comment('bob', T2)] } }), 'other-open'); // author replied
assert.equal(onBob({ comments: { nodes: [comment('me', T1)] }, reviews: { nodes: [reviewC('bob', T2)] } }), 'other-open'); // inline reply
assert.equal(onBob({ comments: { nodes: [comment('me', T1), comment('ci', T2, 'Bot')] } }), 'other-commented-me'); // bots ignored
assert.equal(onBob({ comments: { nodes: [comment('me', T1)] }, commits: { nodes: [{ commit: { committedDate: T2 } }] } }), 'other-commented-me-updated');
assert.equal(onBob({ comments: { nodes: [comment('me', T1), comment('bob', T2)] }, commits: { nodes: [{ commit: { committedDate: T2 } }] } }),
  'other-commented-me-updated'); // author pushed and replied
assert.equal(onBob({ comments: { nodes: [comment('me', T2)] }, commits: { nodes: [{ commit: { committedDate: T1 } }] } }), 'other-commented-me');
assert.equal(onBob({ comments: { nodes: [comment('me', T1)] },
  latestOpinionatedReviews: { nodes: [{ state: 'APPROVED', submittedAt: T2, author: { login: 'me' } }] } }), 'other-approved'); // you approved later
assert.equal(onBob({ comments: { nodes: [comment('me', T1)] },
  latestOpinionatedReviews: { nodes: [{ state: 'APPROVED', submittedAt: T2, author: { login: 'alice' } }] } }), 'other-approved'); // someone approved after
assert.equal(onBob({ comments: { nodes: [comment('me', T1)] },
  reviewRequests: { nodes: [{ requestedReviewer: { login: 'me' } }] } }), 'review-requested'); // re-requested wins

// "Updated after ...": a commit newer than the feedback
const commitAt = at => ({ commits: { nodes: [{ commit: { committedDate: at } }] } });
const changesBy = (login, at) => ({ latestOpinionatedReviews: { nodes: [{ state: 'CHANGES_REQUESTED', submittedAt: at, author: { login } }] } });
assert.equal(key({ comments: { nodes: [comment('bob', T1)] }, ...commitAt(T2) }), 'mine-commented-updated');
assert.equal(key({ comments: { nodes: [comment('bob', T2)] }, ...commitAt(T1) }), 'mine-commented');
assert.deepEqual(run({ ...changesBy('alice', T1), ...commitAt(T2) }), { key: 'mine-changes-updated', who: ['alice'] });
assert.equal(key({ ...changesBy('alice', T2), ...commitAt(T1) }), 'mine-changes');
assert.equal(onBob({ ...changesBy('me', T1), ...commitAt(T2) }), 'other-changes-me-updated');
assert.equal(onBob({ ...changesBy('me', T2), ...commitAt(T1) }), 'other-changes-me');
assert.deepEqual(run({ author: { login: 'bob' }, ...changesBy('alice', T1), ...commitAt(T2) }), { key: 'other-changes-updated', who: ['alice'] });
assert.equal(onBob({ ...changesBy('alice', T2), ...commitAt(T1) }), 'other-changes');

// stacks: page order is newest first, so children usually appear above their parent
const n = (id, base, head, repo = 'r') => ({ id, repo, base, head });
const order = items => stackTree(items).map(o => `${o.item.id}@${o.depth}<${o.parent?.id ?? '-'}`);
assert.deepEqual(order([n('t3', 't2', 't3'), n('x', 'main', 'x'), n('t2', 't1', 't2'), n('t1', 'main', 't1')]),
  ['x@0<-', 't1@0<-', 't2@1<t1', 't3@2<t2']);
assert.deepEqual(order([n('a', 'main', 'feat', 'r1'), n('b', 'feat', 'b', 'r2')]), ['a@0<-', 'b@0<-']); // other repo
assert.deepEqual(order([n('a', 'b', 'a'), n('b', 'a', 'b')]), []); // branch cycle: left alone

// "depends on" in the description
assert.deepEqual(dependsOn('Depends on #12\nAlso depends-on: other/lib#3 and depends on https://github.com/o/r/pull/7', 'me/app'),
  ['me/app#12', 'other/lib#3', 'o/r#7']);
assert.deepEqual(dependsOn(null, 'me/app'), []);
const d = (id, deps, repo = 'r') => ({ id, key: `${repo}#${id}`, repo, base: 'main', head: `h${id}`, dependsOn: deps });
const dorder = items => stackTree(items).map(o => `${o.item.id}@${o.depth}<${o.parent?.id ?? '-'}`);
assert.deepEqual(dorder([d(2, ['r#1']), d(1, [])]), ['1@0<-', '2@1<1']);
assert.deepEqual(dorder([d(2, ['r#9', 'r#1']), d(1, [])]), ['1@0<-', '2@1<1']); // first one on the page
assert.deepEqual(dorder([d(2, ['x#1']), d(1, [], 'x')]), ['1@0<-', '2@1<1']); // other repo
assert.deepEqual(dorder([d(2, ['r#9'])]), ['2@0<-']); // not on the page

console.log('categorize: all checks passed');

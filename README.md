# GitHub Notifications PR Highlighter

A Chrome and Firefox extension that colours pull requests on your [GitHub notifications page](https://github.com/notifications) by review status. You can see at a glance which PRs are approved and ready to merge, which have changes requested, which are waiting on your review, and how stacked PRs depend on each other, without opening each one.

![GitHub notifications page with pull requests coloured by status: approved and ready to merge in green, comments not approved in orange, changes requested in pink, you requested changes in amber, and stacked PRs indented under the PR they build on](Github-Notification-Screenshot-redacted.png)

- Colour-coded rows and a short status label for every pull request notification
- Separate categories for **your own PRs** and **PRs you review**
- Shows **who** requested changes
- Treats a plain comment as feedback, for teams that comment instead of using "Request changes"
- Groups **stacked PRs** (PR B built on PR A's branch) under each other
- Your own colours and labels, and an on/off switch per category
- No server and no tracking: the extension talks only to `api.github.com`, using your own token

## What the colours mean

> **🎨 All colours below are only defaults.** You can change the colour and label of every category, or turn a category off, in the extension's settings. See [Settings](#settings) for how to open them.

### Your pull requests

| Colour | Label | When |
|---|---|---|
| 🟩 Green | Approved · ready to merge | At least one approval and no open change requests |
| 🟥 Red | Changes requested (alice, bob) | Someone requested changes; their usernames are shown |
| 🟫 Ochre | Updated after changes requested (alice) | Someone requested changes and you committed after that |
| 🟧 Orange | Comments · not approved | Someone commented, but nobody approved or requested changes |
| 🟫 Ochre | Updated after comments | Someone commented and you committed after the last comment |
| 🟦 Blue | Waiting for review | No feedback from anyone yet |

### Pull requests by others

| Colour | Label | When |
|---|---|---|
| 🟪 Purple | Your review is requested | You are a requested reviewer, including when the author asks you again after changes |
| 🟨 Amber | You requested changes | Your latest review requested changes |
| 🟫 Ochre | Updated after your change request | You requested changes and the author committed after that |
| 🟨 Amber | You commented | You commented, and since then nobody else has commented or reviewed and no new commit was made |
| 🟫 Ochre | Updated after your comment | You commented and a commit was made after that |
| 🩷 Pink | Changes requested (alice) | Someone else requested changes |
| 🟫 Ochre | Updated after changes requested (alice) | Someone else requested changes and a commit was made after that |
| 🟩 Teal | Approved · not merged | Approved, but not merged yet |
| ⬜ Grey | Open | None of the above |

### Any pull request

| Colour | Label |
|---|---|
| ⬜ Grey | Draft |
| ⬜ Grey, faded | Merged |
| ⬜ Grey, faded | Closed |

If more than one category fits, the first matching row in the tables above is shown. Bot comments, such as CI reports, are ignored.

### Stacked pull requests

If a PR's base branch is the branch of another PR on the page, it is moved directly under that PR, indented, and labelled **↳ stacked on #42**. Each PR and everything stacked on it are framed together as one group, and a line connects each stacked row to the PR it builds on. Longer chains are indented further at each level:

```
owner/repo #42   (Task 1) Let workers declare their permissions
    owner/repo #43   ↳ stacked on #42  (Task 2) Add the permission check
        owner/repo #44   ↳ stacked on #43  (Task 3) ...
```

If the parent PR isn't on the page, the row stays where it is and the label shows the parent's branch name instead, for example `↳ stacked on feature/task-1`.

PRs are also grouped when the description says **depends on #42**, **depends on owner/repo#42** or **depends on** followed by a link to the PR. Those rows are labelled **↳ depends on #42**, including when that PR isn't on the page, and their connecting line is dashed instead of solid. This also works across repositories. If a PR is stacked on a branch and also depends on another PR, the branch wins.

## Installation

The extension is not yet in the Chrome Web Store or on Firefox Add-ons, so you install it from this repository.

### 1. Download the extension

```bash
git clone https://github.com/RuneHeus/GitHub-Notifications-PR-Highlighter.git
```

Or click **Code → Download ZIP** on this page and unzip it somewhere permanent. The browser loads the extension from that folder, so don't delete it afterwards.

### 2a. Chrome, Edge, Brave and other Chromium browsers

1. Open `chrome://extensions` (in Edge, `edge://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `GitHub-Notifications-PR-Highlighter` folder (the one that contains `manifest.json`).
4. The extension appears in the list. Click **Details → Extension options** to add your token (step 3 below).

To update later, run `git pull` (or download the ZIP again), then click the reload icon on the extension's card.

### 2b. Firefox (version 113 or later)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select the `manifest.json` file in the extension folder.
3. Open `about:addons`, click the extension, open the **Permissions** tab and make sure access to **github.com** is turned on.
4. On the **Options** tab of the same page, add your token (step 3 below).

> **Note:** Firefox removes temporary add-ons when it restarts. To keep it installed permanently, either:
> - sign it for free as an unlisted add-on at [addons.mozilla.org](https://addons.mozilla.org/developers/) and install the signed `.xpi` file, or
> - use Firefox Developer Edition or Nightly, set `xpinstall.signatures.required` to `false` in `about:config`, and install the folder zipped as an `.xpi` file.

### 3. Add a GitHub token

The extension needs a token to read pull request status from the GitHub API. **Use a fine-grained, read-only token.**

1. Open GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → [Generate new token](https://github.com/settings/personal-access-tokens/new)**.
2. **Resource owner:** the organisation (or your own account) whose PRs you want coloured.
3. **Repository access:** all repositories, or only the ones you care about.
4. **Permissions → Repository permissions → Pull requests:** `Read-only`. Metadata is added automatically. Don't add anything else.
5. **Expiration:** pick something short, for example 90 days.
6. Generate the token, copy it, paste it into the extension's options and click **Save**.

Some organisations must approve fine-grained tokens before they work. Until an admin approves yours, PRs from that organisation stay uncoloured.

A fine-grained token only covers one owner (one organisation or your personal account). PRs from other owners are left uncoloured. A classic token with the `repo` scope works for every owner, but it also gives full **write** access to all your repositories, so it isn't recommended.

### 4. Use it

Open [github.com/notifications](https://github.com/notifications). Pull request rows are coloured within a second or two. If something is wrong with the token, a yellow message appears at the top of the page.

## Settings

Open the extension's options:
- **Chrome:** `chrome://extensions` → **Details → Extension options**
- **Firefox:** `about:addons` → the extension → **Options**

For each category you can:
- turn it on or off
- pick a colour
- change the label text

Changes apply right away to open notification pages. **Reset categories to defaults** puts the original colours and labels back in the form; click **Save** to keep them.

## Privacy and security

- The token is stored only in your browser's extension storage (`chrome.storage.local`). Websites and other extensions can't read it.
- The token is sent only to `https://api.github.com/graphql`, and only while you are on the notifications page.
- The extension only reads data. It never comments, approves, merges or changes anything on GitHub.
- No analytics, no tracking and no third-party servers.
- The token is stored unencrypted on disk, like saved browser passwords. Use a read-only, short-lived token so a leak has little impact.

## Limitations

- **Page layout:** the extension relies on GitHub's current notifications page layout. If GitHub changes it, colours may stop appearing until the selectors in `content.js` are updated.
- **Team review requests:** only review requests sent to you personally count, not requests sent to a team you are in.
- **Comment history:** only the last 20 comments and comment reviews on each PR are checked.
- **Commit timing:** the "Updated after …" and "You commented" statuses compare feedback with the time a commit was *made*, not when it was pushed.
- **Refresh:** status is fetched once per page load. Reload the page to update it.
- **Row order:** moving stacked PRs only changes what you see; GitHub's own order comes back on reload.
- **One token at a time:** only one token can be set, so only one organisation is covered with a fine-grained token.

Issues and pull requests are welcome.

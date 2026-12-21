# PR Pulse

A fast React + Vite + Tailwind dashboard that tracks all public Pull Requests for any GitHub profile — showing their repositories, statuses, comments, reviews, and live unread update notifications.

## Features

- **Public GitHub Profile Lookup**: Fetches profile details and all authored PRs (with pagination) using the public GitHub REST & Search APIs — no token required.
- **Repository Grouping & Views**: Switch between a flat **List** view and **By Repo** grouped view, filter by status (`Open`, `Merged`, `Closed`, `Draft`, `Unread`), repository, or search query.
- **Live Update Detection & Auto-Polling**: Stores a per-profile baseline snapshot in `localStorage`. On each poll (`1m`–`10m` or `Off`) or manual refresh, it detects:
  - Newly opened PRs
  - Status changes (e.g., `open` → `merged`, `draft` → `open`)
  - New comments (`+N comments`)
  - Other PR updates
- **Updates Timeline Drawer**: Review all detected changes in one place and jump directly to any PR.
- **PR Detail Drawer**: Lazy-loads diff stats (`+add/-del`), branch refs, conversation comments, reviews (`Approved`, `Changes requested`, `Commented`), and inline review comments.
- **Demo Mode**: Explore the UI or simulate live PR updates without spending API quota.
- **Dark / Light Theme** with persisted preference.

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Note on GitHub Rate Limits

Because this app uses unauthenticated public GitHub API requests, GitHub limits core REST requests to **60/hour** and Search requests to **10/minute** per IP. PR Pulse minimizes requests (2 calls per profile load, lazy-loaded and cached PR timelines) and displays remaining quota in the profile header.

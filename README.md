# GitPulse

A React + Vite + Tailwind dashboard that tracks public **Pull Requests**, **Issues raised**, repositories, statuses, comments, reviews, and live unread updates for any GitHub profile — right in the browser, zero setup required.

**Live:** [https://gitpulse-tracker.vercel.app/](https://gitpulse-tracker.vercel.app/)

## Features

- **Public GitHub Profile Lookup**: Fetches profile info, authored PRs, and raised issues (with pagination) using GitHub's public REST & Search APIs — no token required.
- **In-App Pull Requests & Issues Views**: Switch between **Pull Requests** and **Issues** directly in the web app, with status/repo/search filters, **List** and **By Repo** views, and slide-over detail drawers with full descriptions and comments.
- **One-Click Watchlist**: Save GitHub profiles to your browser's watchlist and re-check them anytime with a single click.
- **Live Update Detection & Auto-Polling**: Stores baseline PR snapshots in `localStorage` to highlight new PRs, status changes (`open → merged`), and comment deltas (`+N comments`).
- **Demo Mode**: Explore the full UI and simulate live updates without spending API quota.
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

## GitHub Rate Limits

Unauthenticated public API requests are limited to **60 core req/hr** and **10 search req/min** per IP. GitPulse caches PR/issue timelines and displays your remaining quota in the profile header.

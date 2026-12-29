interface JiraHostConfig {
  baseUrl: string;
  searchPath: string;
  version: 'v2' | 'v3';
}

const ALLOWED_JIRA_HOSTS: Record<string, JiraHostConfig> = {
  'mifosforge.jira.com': {
    baseUrl: 'https://mifosforge.jira.com',
    searchPath: '/rest/api/3/search/jql',
    version: 'v3',
  },
  'issues.apache.org': {
    baseUrl: 'https://issues.apache.org/jira',
    searchPath: '/jira/rest/api/2/search',
    version: 'v2',
  },
  'jira.atlassian.com': {
    baseUrl: 'https://jira.atlassian.com',
    searchPath: '/rest/api/2/search',
    version: 'v2',
  },
  'jira.mongodb.org': {
    baseUrl: 'https://jira.mongodb.org',
    searchPath: '/rest/api/2/search',
    version: 'v2',
  },
  'issues.redhat.com': {
    baseUrl: 'https://issues.redhat.com',
    searchPath: '/rest/api/2/search',
    version: 'v2',
  },
  'hibernate.atlassian.net': {
    baseUrl: 'https://hibernate.atlassian.net',
    searchPath: '/rest/api/3/search/jql',
    version: 'v3',
  },
  'elastic.atlassian.net': {
    baseUrl: 'https://elastic.atlassian.net',
    searchPath: '/rest/api/3/search/jql',
    version: 'v3',
  },
};

const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{0,15}$/;
const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]{0,15}-\d{1,6}$/;

interface MinimalReq {
  method?: string;
  query: Record<string, string | string[] | undefined>;
}

interface MinimalRes {
  status: (code: number) => MinimalRes;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

function param(req: MinimalReq, key: string): string {
  const val = req.query[key];
  return (Array.isArray(val) ? val[0] : val ?? '').trim();
}

function escapeJqlText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').slice(0, 80);
}

interface RawJiraIssue {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    status?: { name?: string; statusCategory?: { key?: string; name?: string } };
    issuetype?: { name?: string };
    priority?: { name?: string } | null;
    assignee?: { displayName?: string; name?: string } | null;
    reporter?: { displayName?: string; name?: string } | null;
    labels?: string[];
    created?: string;
    updated?: string;
  };
}

export default async function handler(req: MinimalReq, res: MinimalRes): Promise<void> {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const host = param(req, 'host').toLowerCase();
  const config = ALLOWED_JIRA_HOSTS[host];
  if (!config) {
    res.status(400).json({
      error: `Unsupported Jira host. Allowed: ${Object.keys(ALLOWED_JIRA_HOSTS).join(', ')}`,
    });
    return;
  }

  const rawKeys = param(req, 'keys');
  const keysList = rawKeys
    ? Array.from(
        new Set(
          rawKeys
            .split(',')
            .map((k) => k.trim().toUpperCase())
            .filter((k) => ISSUE_KEY_RE.test(k))
        )
      ).slice(0, 50)
    : [];

  const project = param(req, 'project').toUpperCase();
  if (keysList.length === 0 && !PROJECT_KEY_RE.test(project)) {
    res.status(400).json({ error: 'Invalid Jira project key or ticket keys.' });
    return;
  }

  const statusCat = param(req, 'status').toLowerCase();
  const onlyUnassigned = param(req, 'onlyUnassigned') === 'true';
  const queryText = param(req, 'q');
  const maxRaw = Number(param(req, 'maxResults') || 50);
  const maxResults = Number.isFinite(maxRaw) ? Math.max(1, Math.min(100, Math.round(maxRaw))) : 50;

  let jql: string;
  if (keysList.length > 0) {
    jql = `key in (${keysList.join(',')}) ORDER BY updated DESC`;
  } else {
    const clauses: string[] = [`project = ${project}`];
    if (statusCat === 'new' || statusCat === 'indeterminate' || statusCat === 'done') {
      clauses.push(`statusCategory = "${statusCat}"`);
    }
    if (onlyUnassigned) {
      clauses.push('assignee is EMPTY');
    }
    if (queryText) {
      clauses.push(`text ~ "${escapeJqlText(queryText)}"`);
    }
    jql = `${clauses.join(' AND ')} ORDER BY updated DESC`;
  }

  const fields = 'summary,status,issuetype,priority,assignee,reporter,labels,created,updated';
  const targetUrl = `https://${host}${config.searchPath}?jql=${encodeURIComponent(jql)}&maxResults=${maxResults}&fields=${fields}`;

  try {
    const upstream = await fetch(targetUrl, {
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      res.status(upstream.status).json({
        error: `Jira returned ${upstream.status}${detail ? `: ${detail.slice(0, 180)}` : ''}`,
      });
      return;
    }

    const data = (await upstream.json()) as {
      total?: number;
      issues?: RawJiraIssue[];
    };

    const issues = (data.issues ?? [])
      .filter((item) => item.key && item.fields)
      .map((item) => {
        const f = item.fields!;
        const key = item.key!;
        const rawCat = (f.status?.statusCategory?.key ?? '').toLowerCase();
        const statusCategory: 'new' | 'indeterminate' | 'done' | 'other' =
          rawCat === 'new' || rawCat === 'indeterminate' || rawCat === 'done' ? rawCat : 'other';

        return {
          id: item.id ?? key,
          key,
          url: `${config.baseUrl}/browse/${encodeURIComponent(key)}`,
          summary: f.summary ?? '(No summary)',
          status: f.status?.name ?? 'Unknown',
          statusCategory,
          issueType: f.issuetype?.name ?? 'Issue',
          priority: f.priority?.name ?? null,
          assignee: f.assignee?.displayName ?? f.assignee?.name ?? null,
          reporter: f.reporter?.displayName ?? f.reporter?.name ?? null,
          labels: Array.isArray(f.labels) ? f.labels : [],
          created: f.created ?? '',
          updated: f.updated ?? '',
        };
      });

    res.setHeader('Cache-Control', 's-maxage=90, stale-while-revalidate=300');
    res.status(200).json({
      host,
      baseUrl: config.baseUrl,
      project,
      jql,
      total: typeof data.total === 'number' ? data.total : null,
      issues,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? `Failed to reach Jira: ${err.message}` : 'Failed to reach Jira.',
    });
  }
}

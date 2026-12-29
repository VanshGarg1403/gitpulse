export interface JiraTicketLink {
  key: string;
  url: string | null;
}

const DEFAULT_ORG_JIRA: Record<string, string> = {
  openmf: 'https://mifosforge.jira.com',
  apache: 'https://issues.apache.org/jira',
  atlassian: 'https://jira.atlassian.com',
  mongodb: 'https://jira.mongodb.org',
  elastic: 'https://elastic.atlassian.net',
  redhat: 'https://issues.redhat.com',
  jboss: 'https://issues.redhat.com',
  hibernate: 'https://hibernate.atlassian.net',
  quarkusio: 'https://issues.redhat.com',
};

const DEFAULT_PREFIX_JIRA: Record<string, string> = {
  MIFOSAC: 'https://mifosforge.jira.com',
  MIFOSX: 'https://mifosforge.jira.com',
  MIFOS: 'https://mifosforge.jira.com',
  WEB: 'https://mifosforge.jira.com',
  FINERACT: 'https://issues.apache.org/jira',
  SHIRO: 'https://issues.apache.org/jira',
  KAFKA: 'https://issues.apache.org/jira',
  SPARK: 'https://issues.apache.org/jira',
  HADOOP: 'https://issues.apache.org/jira',
  CAMEL: 'https://issues.apache.org/jira',
  LUCENE: 'https://issues.apache.org/jira',
  FLINK: 'https://issues.apache.org/jira',
};

const IGNORED_PREFIXES = new Set([
  'PR',
  'HTTP',
  'HTTPS',
  'UTF',
  'SHA',
  'ISO',
  'RFC',
  'CVE',
  'ES',
  'TLS',
  'AES',
  'RSA',
  'MD',
  'CSS',
  'HTML',
  'JS',
  'TS',
  'UI',
  'UX',
  'API',
  'SQL',
  'JWT',
  'EC',
  'GH',
  'ID',
  'NO',
  'V',
  'CPU',
  'GPU',
  'OS',
  'IP',
  'TCP',
  'UDP',
  'DNS',
  'AWS',
  'GCP',
  'CLI',
  'SDK',
  'EOF',
  'EOL',
  'ERR',
  'FIX',
  'BUG',
  'DOC',
  'REF',
  'JDK',
  'JRE',
  'JVM',
  'NODE',
  'PY',
  'WIN',
  'MAC',
  'ARM',
]);

const JIRA_KEY_RE = /\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b/g;

function normalizeSafeBaseUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return trimmed;
  } catch {
    return null;
  }
}

export function extractJiraKeys(text: string): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(JIRA_KEY_RE)) {
    const key = m[1];
    const prefix = key.split('-')[0];
    if (IGNORED_PREFIXES.has(prefix) || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
}

export function resolveJiraBaseUrl(
  repoFullName: string,
  key: string,
  customMappings: Record<string, string> = {}
): string | null {
  const repoKey = repoFullName.toLowerCase();
  const owner = repoKey.split('/')[0] ?? '';
  const prefix = key.split('-')[0];

  const candidates = [
    customMappings[repoKey],
    customMappings[owner],
    customMappings[prefix],
    customMappings[prefix.toLowerCase()],
    DEFAULT_ORG_JIRA[owner],
    DEFAULT_PREFIX_JIRA[prefix],
  ];

  for (const c of candidates) {
    const safe = normalizeSafeBaseUrl(c);
    if (safe) return safe;
  }
  return null;
}

export function resolveJiraTickets(
  repoFullName: string,
  text: string,
  customMappings: Record<string, string> = {}
): JiraTicketLink[] {
  return extractJiraKeys(text).map((key) => {
    const base = resolveJiraBaseUrl(repoFullName, key, customMappings);
    return {
      key,
      url: base ? `${base}/browse/${encodeURIComponent(key)}` : null,
    };
  });
}

export interface JiraHostOption {
  host: string;
  label: string;
  baseUrl: string;
}

export const SUPPORTED_JIRA_HOSTS: JiraHostOption[] = [
  { host: 'mifosforge.jira.com', label: 'Mifos / openMF', baseUrl: 'https://mifosforge.jira.com' },
  { host: 'issues.apache.org', label: 'Apache', baseUrl: 'https://issues.apache.org/jira' },
  { host: 'jira.mongodb.org', label: 'MongoDB', baseUrl: 'https://jira.mongodb.org' },
  { host: 'hibernate.atlassian.net', label: 'Hibernate', baseUrl: 'https://hibernate.atlassian.net' },
  { host: 'issues.redhat.com', label: 'Red Hat', baseUrl: 'https://issues.redhat.com' },
  { host: 'jira.atlassian.com', label: 'Atlassian', baseUrl: 'https://jira.atlassian.com' },
  { host: 'elastic.atlassian.net', label: 'Elastic', baseUrl: 'https://elastic.atlassian.net' },
];

export interface JiraPreset {
  label: string;
  host: string;
  project: string;
}

export const JIRA_PRESETS: JiraPreset[] = [
  { label: 'openMF WEB', host: 'mifosforge.jira.com', project: 'WEB' },
  { label: 'openMF MIFOSAC', host: 'mifosforge.jira.com', project: 'MIFOSAC' },
  { label: 'Apache FINERACT', host: 'issues.apache.org', project: 'FINERACT' },
  { label: 'Apache SHIRO', host: 'issues.apache.org', project: 'SHIRO' },
  { label: 'Apache KAFKA', host: 'issues.apache.org', project: 'KAFKA' },
  { label: 'MIFOSX', host: 'mifosforge.jira.com', project: 'MIFOSX' },
];

/**
 * Maps a GitHub org or owner/repo to known public Jira project board(s)
 * so the Issues tab can automatically show Jira tickets alongside GitHub issues.
 */
export function mapOrgOrRepoToJira(target: string): JiraPreset[] {
  const lower = target.trim().toLowerCase();
  const [owner, repo = ''] = lower.split('/');

  if (owner === 'openmf') {
    if (repo === 'web-app') {
      return [{ label: 'WEB', host: 'mifosforge.jira.com', project: 'WEB' }];
    }
    if (repo.includes('field-officer') || repo.includes('mobile') || repo.includes('android')) {
      return [{ label: 'MIFOSAC', host: 'mifosforge.jira.com', project: 'MIFOSAC' }];
    }
    return [
      { label: 'WEB', host: 'mifosforge.jira.com', project: 'WEB' },
      { label: 'MIFOSAC', host: 'mifosforge.jira.com', project: 'MIFOSAC' },
      { label: 'MIFOSX', host: 'mifosforge.jira.com', project: 'MIFOSX' },
    ];
  }

  if (owner === 'apache') {
    if (repo === 'fineract') {
      return [{ label: 'FINERACT', host: 'issues.apache.org', project: 'FINERACT' }];
    }
    if (repo === 'shiro') {
      return [{ label: 'SHIRO', host: 'issues.apache.org', project: 'SHIRO' }];
    }
    if (repo === 'kafka') {
      return [{ label: 'KAFKA', host: 'issues.apache.org', project: 'KAFKA' }];
    }
    return [
      { label: 'FINERACT', host: 'issues.apache.org', project: 'FINERACT' },
      { label: 'SHIRO', host: 'issues.apache.org', project: 'SHIRO' },
      { label: 'KAFKA', host: 'issues.apache.org', project: 'KAFKA' },
    ];
  }

  if (owner === 'mongodb') {
    return [{ label: 'SERVER', host: 'jira.mongodb.org', project: 'SERVER' }];
  }

  if (owner === 'hibernate') {
    return [{ label: 'HHH', host: 'hibernate.atlassian.net', project: 'HHH' }];
  }

  return [];
}

export type JiraStatusCategory = 'new' | 'indeterminate' | 'done' | 'other';

export interface JiraTicketItem {
  id: string;
  key: string;
  url: string;
  summary: string;
  status: string;
  statusCategory: JiraStatusCategory;
  issueType: string;
  priority: string | null;
  assignee: string | null;
  reporter: string | null;
  labels: string[];
  created: string;
  updated: string;
}

export interface JiraSearchResult {
  host: string;
  baseUrl: string;
  project: string;
  jql: string;
  total: number | null;
  issues: JiraTicketItem[];
}

export function normalizeJiraProjectKey(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,15}$/.test(cleaned)) return null;
  return cleaned;
}

export function buildJiraProxyQuery(params: {
  host: string;
  project: string;
  status?: string;
  onlyUnassigned?: boolean;
  q?: string;
  maxResults?: number;
}): string {
  const sp = new URLSearchParams();
  sp.set('host', params.host);
  sp.set('project', params.project);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.onlyUnassigned) sp.set('onlyUnassigned', 'true');
  if (params.q?.trim()) sp.set('q', params.q.trim());
  sp.set('maxResults', String(params.maxResults ?? 50));
  return `/api/jira?${sp.toString()}`;
}

export async function fetchJiraTickets(params: {
  host: string;
  project: string;
  status?: string;
  onlyUnassigned?: boolean;
  q?: string;
  maxResults?: number;
}): Promise<JiraSearchResult> {
  const res = await fetch(buildJiraProxyQuery(params));
  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    throw new Error(
      `Jira proxy unavailable (HTTP ${res.status}). On localhost, deploy to Vercel or run \`vercel dev\`.`
    );
  }
  if (!res.ok) {
    const msg =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Jira request failed (${res.status})`;
    throw new Error(msg);
  }
  return payload as JiraSearchResult;
}

/**
 * Extracts unique Jira ticket keys from a profile's PRs/issues and groups them
 * by supported Jira host so they can be batch-fetched in 1 call per host.
 */
export function collectProfileJiraKeyGroups(
  items: Array<{ repoFullName: string; title: string; body?: string | null }>
): Array<{ host: string; keys: string[] }> {
  const supported = new Set(SUPPORTED_JIRA_HOSTS.map((h) => h.host));
  const byHost = new Map<string, Set<string>>();

  for (const item of items) {
    const text = `${item.title}\n${item.body ?? ''}`;
    for (const ticket of resolveJiraTickets(item.repoFullName, text)) {
      if (!ticket.url) continue;
      let host = '';
      try {
        host = new URL(ticket.url).hostname.toLowerCase();
      } catch {
        continue;
      }
      if (!supported.has(host)) continue;
      let set = byHost.get(host);
      if (!set) {
        set = new Set<string>();
        byHost.set(host, set);
      }
      set.add(ticket.key);
    }
  }

  return Array.from(byHost.entries()).map(([host, keys]) => ({
    host,
    keys: Array.from(keys).slice(0, 50),
  }));
}

export async function fetchJiraTicketsByKeys(host: string, keys: string[]): Promise<JiraSearchResult> {
  const sp = new URLSearchParams();
  sp.set('host', host);
  sp.set('keys', keys.slice(0, 50).join(','));
  sp.set('maxResults', String(Math.min(50, Math.max(1, keys.length))));
  const res = await fetch(`/api/jira?${sp.toString()}`);
  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    throw new Error(`Jira proxy unavailable (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    const msg =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Jira request failed (${res.status})`;
    throw new Error(msg);
  }
  return payload as JiraSearchResult;
}

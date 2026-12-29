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

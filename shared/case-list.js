const invalid = () => {
  throw Object.assign(new Error('INVALID_CASE_LIST'), { status: 400 });
};
export function azureSuite(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Object.assign(Error('INVALID_AZURE_SUITE'), { status: 400 });
  }
  const path = url.pathname.match(/^\/([^/]+)\/([^/]+)\/_testPlans\/(?:execute|define)\/?$/i);
  const planId = url.searchParams.get('planId'),
    suiteId = url.searchParams.get('suiteId');
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'dev.azure.com' ||
    url.port ||
    url.username ||
    url.password ||
    !path ||
    !/^\d{1,12}$/.test(planId || '') ||
    !/^\d{1,12}$/.test(suiteId || '') ||
    Number(planId) < 1 ||
    Number(suiteId) < 1
  )
    throw Object.assign(Error('INVALID_AZURE_SUITE'), { status: 400 });
  let organization, project;
  try {
    organization = decodeURIComponent(path[1]);
    project = decodeURIComponent(path[2]);
  } catch {
    throw Object.assign(Error('INVALID_AZURE_SUITE'), { status: 400 });
  }
  if (
    !/^[a-z0-9][a-z0-9-]{0,99}$/i.test(organization) ||
    !project ||
    project.length > 200 ||
    /[\\/\x00-\x1f]/.test(project)
  )
    throw Object.assign(Error('INVALID_AZURE_SUITE'), { status: 400 });
  return {
    organization,
    project,
    planId,
    suiteId,
    url: `https://dev.azure.com/${encodeURIComponent(organization)}/${encodeURIComponent(project)}/_testPlans/execute?planId=${planId}&suiteId=${suiteId}`,
  };
}
export function listCase(id, title, source) {
  id = String(id).trim();
  title = String(title).trim();
  if (!/^\d{1,20}$/.test(id) || !title || title.length > 1000) invalid();
  id = id.replace(/^0+(?=\d)/, '');
  if (id === '0') invalid();
  const reference = /^(?:MTC|ATC)(?:[_-][a-z]+)*[_-]?\d+/i.test(title) ? title : `MTC_${id}`;
  return {
    sourceCaseId: id,
    sourceCaseUrl: `https://dev.azure.com/${encodeURIComponent(source.organization)}/${encodeURIComponent(source.project)}/_workitems/edit/${id}`,
    reference: reference.slice(0, 500),
    caseId: reference.match(/^(?:MTC|ATC)(?:[_-][a-z]+)*[_-]?\d+/i)?.[0] || `MTC_${id}`,
    title: title.replace(/^(?:MTC|ATC)(?:[_-][a-z]+)*[_-]?\d+\s*[_\-:]\s*/i, '') || title,
    originalTitle: title,
    status: 'PENDIENTE',
    result: 'not_run',
    disposition: 'active',
    automation: /^ATC/i.test(reference) ? 'to_review' : 'not_automated',
    classification: 'functional',
    testType: /^ATC/i.test(reference) ? '' : 'manual',
    steps: [],
  };
}
export function csvRows(text) {
  if (text.length > 1000000) throw Error('CONTENT_TOO_LARGE');
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const counts = { '\t': 0, ';': 0, ',': 0 };
  let inside = false;
  for (let i = 0; i < first.length; i++) {
    if (first[i] === '"') {
      if (inside && first[i + 1] === '"') i++;
      else inside = !inside;
    } else if (!inside && first[i] in counts) counts[first[i]]++;
  }
  const delimiter = counts['\t'] ? '\t' : counts[';'] > counts[','] ? ';' : ',';
  const rows = [];
  let row = [],
    cell = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (quoted || cell === '') quoted = !quoted;
      else invalid();
    } else if (!quoted && (c === delimiter || c === '\n' || c === '\r')) {
      row.push(cell);
      cell = '';
      if (c !== delimiter) {
        if (c === '\r' && text[i + 1] === '\n') i++;
        if (row.some((v) => v.trim())) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  if (quoted) invalid();
  row.push(cell);
  if (row.some((v) => v.trim())) rows.push(row);
  return rows;
}
const normal = (value) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
export function caseList(text, source) {
  const rows = csvRows(text);
  if (!rows.length) invalid();
  const headers = rows[0].map(normal);
  let id = headers.findIndex((h) =>
    ['id', 'testcaseid', 'idcasodeprueba', 'workitemid'].includes(h),
  );
  let title = headers.findIndex((h) => ['title', 'titulo', 'nombre', 'casodeprueba'].includes(h));
  const header = id >= 0 && title >= 0,
    type = headers.findIndex((h) => ['workitemtype', 'tipodeelementodetrabajo'].includes(h));
  if (!header) {
    id = 0;
    title = 1;
  }
  const unique = new Map();
  for (const row of rows.slice(header ? 1 : 0)) {
    if (!row[id]?.trim()) continue;
    if (type >= 0 && row[type] && !['testcase', 'casodeprueba'].includes(normal(row[type])))
      continue;
    const item = listCase(row[id], row[title] || '', source);
    if (!unique.has(item.sourceCaseId)) unique.set(item.sourceCaseId, item);
    if (unique.size > 500) throw Error('CASE_LIST_LIMIT');
  }
  if (!unique.size) invalid();
  return [...unique.values()];
}

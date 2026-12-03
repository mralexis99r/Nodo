import { azureSuite, listCase } from '../shared/case-list.js';

export async function fetchCaseList(url, token, fetchImpl = fetch) {
  const source = azureSuite(url),
    cases = new Map(),
    tokens = new Set();
  const signal = AbortSignal.timeout(20000);
  let continuation = '',
    name = '';
  try {
    for (let page = 0; page < 10; page++) {
      const endpoint = new URL(
        `https://dev.azure.com/${encodeURIComponent(source.organization)}/${encodeURIComponent(source.project)}/_apis/testplan/Plans/${source.planId}/Suites/${source.suiteId}/TestCase`,
      );
      endpoint.search = new URLSearchParams({
        'api-version': '7.1',
        witFields: 'System.Title',
        expand: 'true',
        isRecursive: 'false',
        ...(continuation ? { continuationToken: continuation } : {}),
      }).toString();
      const response = await fetchImpl(endpoint, {
        headers: {
          Authorization: `Basic ${Buffer.from(`:${token}`).toString('base64')}`,
          Accept: 'application/json',
        },
        redirect: 'error',
        signal,
      });
      if ([401, 403].includes(response.status)) throw Error('AZURE_ACCESS_DENIED');
      if (!response.ok) throw Error('AZURE_UNAVAILABLE');
      const body = await response.text();
      if (body.length > 2000000) throw Error('CASE_LIST_LIMIT');
      const data = JSON.parse(body);
      if (!Array.isArray(data.value)) throw Error('AZURE_UNAVAILABLE');
      for (const item of data.value) {
        const fields = Object.assign({}, ...(item.workItem?.workItemFields || []));
        const row = listCase(
          item.workItem?.id,
          item.workItem?.name || fields['System.Title'] || '',
          source,
        );
        cases.set(row.sourceCaseId, row);
        name ||= item.testSuite?.name || '';
        if (cases.size > 500) throw Error('CASE_LIST_LIMIT');
      }
      continuation = response.headers.get('x-ms-continuationtoken') || '';
      if (!continuation) return { source, name, cases: [...cases.values()] };
      if (tokens.has(continuation)) throw Error('AZURE_UNAVAILABLE');
      tokens.add(continuation);
    }
    throw Error('CASE_LIST_LIMIT');
  } catch (error) {
    if (['AZURE_ACCESS_DENIED', 'CASE_LIST_LIMIT', 'INVALID_AZURE_SUITE'].includes(error.message))
      throw Object.assign(error, { status: error.message === 'AZURE_ACCESS_DENIED' ? 403 : 400 });
    throw Object.assign(Error('AZURE_UNAVAILABLE'), { status: 502 });
  }
}

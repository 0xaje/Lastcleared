// Confluence REST v2 calls, as the app: the app writes and checks its own records.
// Confluence is an optional connection; every failure is reported as a status, never as success.
import api, { route } from '@forge/api';
import type { ConfluencePage, ConfluencePort } from './ports';

function toPage(data: any): ConfluencePage {
  const webui: string | undefined = data?._links?.webui;
  const base: string | undefined = data?._links?.base;
  return {
    id: String(data.id),
    version: Number(data?.version?.number ?? 0),
    title: String(data.title ?? ''),
    status: String(data.status ?? 'current'),
    url: webui ? (base ? base + webui : `/wiki${webui}`) : undefined,
  };
}

export const forgeConfluence: ConfluencePort = {
  async space(key) {
    if (!key) {
      // Tell "no space chosen yet" apart from "this site has no Confluence the app can reach".
      try {
        const probe = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?limit=1`, { headers: { Accept: 'application/json' } });
        if (probe.status === 401 || probe.status === 403 || probe.status === 404) return { status: 'not_connected' };
      } catch {
        return { status: 'not_connected' };
      }
      return { status: 'no_space' };
    }
    if (!/^[A-Za-z0-9~_-]{1,64}$/.test(key)) return { status: 'space_not_found' };
    let res;
    try {
      res = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?keys=${key}&limit=1`, {
        headers: { Accept: 'application/json' },
      });
    } catch {
      return { status: 'not_connected' };
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) return { status: 'not_connected' };
    if (!res.ok) return { status: 'error' };
    const data: any = await res.json();
    const s = data?.results?.[0];
    if (!s) return { status: 'space_not_found' };
    return { status: 'ok', space: { id: String(s.id), key: String(s.key), name: String(s.name ?? s.key) } };
  },

  async createPage(spaceId, title, storageBody) {
    const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ spaceId, status: 'current', title, body: { representation: 'storage', value: storageBody } }),
    });
    if (!res.ok) throw new Error(`Confluence did not create the page (${res.status})`);
    return toPage(await res.json());
  },

  async updatePage(pageId, title, storageBody, nextVersion) {
    const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        id: pageId,
        status: 'current',
        title,
        body: { representation: 'storage', value: storageBody },
        version: { number: nextVersion, message: 'Updated by LastCleared' },
      }),
    });
    if (!res.ok) throw new Error(`Confluence did not update the page (${res.status})`);
    return toPage(await res.json());
  },

  async getPage(pageId) {
    if (!/^\d{1,20}$/.test(pageId)) return null;
    const res = await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404 || res.status === 403) return null;
    if (!res.ok) throw new Error(`Confluence could not be read (${res.status})`);
    return toPage(await res.json());
  },
};

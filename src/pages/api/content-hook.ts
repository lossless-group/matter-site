// Wake-up receiver for lossless-hook-relay, the same contract as
// lossless-changelog and client-portals-site.
//
// The relay forwards { repo, ref, before, after, forced }, signed with
// RELAY_FORWARD_SECRET, when the memo repo is pushed. We record `after` as the
// content head in the push ledger (lib/github-ledger.ts), and every instance
// reads memos at that commit from its next render on. Nothing else refreshes
// memo content: there is no timer.
export const prerender = false;

import type { APIRoute } from 'astro';
import { recordHeads } from '../../lib/github-ledger';
import { verify } from '../../lib/hook-signature';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const env = (k: string): string | undefined => (import.meta.env as any)[k] ?? process.env[k];

export const POST: APIRoute = async ({ request }) => {
  const raw = await request.text();
  if (!verify(raw, request.headers.get('x-relay-signature-256'), env('RELAY_FORWARD_SECRET'))) {
    return json(401, { error: 'bad signature' });
  }

  let body: { repo?: string; ref?: string; after?: string };
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'bad json' });
  }

  // Same defaults as getConfig() in lib/github-content.ts.
  const repo = `${env('GITHUB_CONTENT_OWNER') || 'lossless-group'}/${env('GITHUB_CONTENT_REPO') || 'dark-matter-private-data'}`;
  const branch = env('GITHUB_CONTENT_BRANCH') || 'main';
  if (body.repo?.toLowerCase() !== repo.toLowerCase()) return new Response(null, { status: 204 });
  if (body.ref && body.ref !== `refs/heads/${branch}`) return new Response(null, { status: 204 });
  if (!body.after || /^0+$/.test(body.after)) return new Response(null, { status: 204 });

  await recordHeads({ content: body.after });
  return json(202, { recorded: body.after.slice(0, 7) });
};

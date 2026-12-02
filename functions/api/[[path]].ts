import { applySecurityHeadersToFetchResponse } from '../../api-helpers.ts';
import { handleWorkerRequest, type WorkerEnv } from '../../worker.ts';

interface PagesFunctionContext {
  request: Request;
  env: WorkerEnv;
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const { pathname } = new URL(context.request.url);
  const response = await handleWorkerRequest(context.request, context.env);
  const isSensitiveRoute =
    pathname.startsWith('/api/spotify/') ||
    pathname.startsWith('/api/moderation/');
  return applySecurityHeadersToFetchResponse(response, isSensitiveRoute);
}

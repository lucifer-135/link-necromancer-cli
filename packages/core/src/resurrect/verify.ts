/**
 * Fetch helper; wraps `guardedFetch` and reports the final URL, which
 * `guardedFetch` does not return. The SSRF guard runs before every request.
 */

import { guardedFetch } from "../check/ssrf.js";
import type { SchedulerLike } from "../check/ssrf.js";
import type { HttpClient, HttpResponse, Ports } from "../ports/index.js";

export interface FetchOutcome {
  response: HttpResponse;
  finalUrl: string;
  redirectChain: Array<{ url: string; status: number }>;
}

export class UntrustedHopError extends Error {
  constructor(url: string) {
    super(`Redirect left the trusted domains: ${url}`);
    this.name = "UntrustedHopError";
  }
}

/**
 * GET `url` through `guardedFetch`. When `allowHop` is given, any hop whose
 * URL it rejects aborts the fetch before that hop connects.
 */
export async function fetchFollowing(
  url: string,
  ports: Pick<Ports, "http" | "dns">,
  scheduler: SchedulerLike,
  signal?: AbortSignal,
  allowHop?: (url: string) => boolean,
): Promise<FetchOutcome> {
  let finalUrl = url;
  const observingHttp: HttpClient = {
    fetch(hopUrl, options) {
      if (allowHop && !allowHop(hopUrl)) throw new UntrustedHopError(hopUrl);
      finalUrl = hopUrl;
      return ports.http.fetch(hopUrl, options);
    },
  };
  const { response, redirectChain } = await guardedFetch(
    url,
    { method: "GET", redirect: "manual", ...(signal ? { signal } : {}) },
    { http: observingHttp, dns: ports.dns },
    scheduler,
  );
  return { response, finalUrl, redirectChain };
}

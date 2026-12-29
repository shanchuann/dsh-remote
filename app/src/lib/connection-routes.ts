/** Pure route selection shared by the VPN layer and the connection store. */

export interface ActiveVpnRoute {
  hostId: string;
  /** Host URL reachable through the active embedded WireGuard tunnel. */
  vpnBaseUrl: string;
  /** Paired LAN (or legacy fallback) URL for this same Host. */
  directBaseUrl: string;
}

export interface SavedConnectionRoute {
  baseUrl: string;
  altBaseUrl?: string;
  hostId?: string;
}

let activeVpnRoute: ActiveVpnRoute | null = null;

/** WireGuard status changes publish the usable route here. */
export function setActiveVpnRoute(route: ActiveVpnRoute | null): void {
  activeVpnRoute = route;
}

export function getActiveVpnRoute(): ActiveVpnRoute | null {
  return activeVpnRoute;
}

/**
 * Candidate Host URLs in priority order. When the embedded tunnel for this
 * Host is active, its private URL comes first; saved LAN addresses remain
 * fallbacks. A route for another Host is never mixed in.
 */
export function connectionCandidates(saved: SavedConnectionRoute, vpnRoute: ActiveVpnRoute | null): string[] {
  const urls: string[] = [];
  const add = (value: string | undefined) => {
    if (typeof value === 'string' && value.length > 0 && !urls.includes(value)) urls.push(value);
  };
  const matches = vpnRoute !== null && typeof saved.hostId === 'string' && saved.hostId.length > 0 && saved.hostId === vpnRoute.hostId;
  if (matches && vpnRoute) add(vpnRoute.vpnBaseUrl);
  add(saved.baseUrl);
  add(saved.altBaseUrl);
  if (matches && vpnRoute) add(vpnRoute.directBaseUrl);
  return urls;
}

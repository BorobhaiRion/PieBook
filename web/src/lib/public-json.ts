/** JSON for the mobile app. Public data only, so any origin and any CDN may keep it for a minute. */
export function publicJson(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "access-control-allow-origin": "*",
      "cache-control": status === 200 ? "public, s-maxage=60, stale-while-revalidate=300" : "no-store",
    },
  });
}

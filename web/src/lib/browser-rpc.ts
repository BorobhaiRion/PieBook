const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Calls a database function as a signed-out visitor, straight from the browser. It uses none of the website's own allowance. */
export async function callDatabase<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!url || !key) throw new Error("No database");
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST", keepalive: true, headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

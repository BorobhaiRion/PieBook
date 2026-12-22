export function NotConfigured({ what }: { what: string }) {
  return (
    <div className="mx-auto max-w-md rounded-sm border border-sky-200 bg-sky-50 p-6 text-sm text-sky-900">
      <p className="font-semibold">{what} need a database</p>
      <p className="mt-2">
        Connect Supabase to turn this on: copy <code>web/.env.example</code> to{" "}
        <code>web/.env.local</code>, fill in your project URL and anon key, run the SQL
        files in <code>supabase/migrations</code>, then restart the dev server.
      </p>
    </div>
  );
}

"""Supabase REST access with the service-role key. Server side only."""
import os
from urllib.parse import urlencode

from .http import request_json


class Db:
    def __init__(self):
        url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        if not url or not key:
            raise SystemExit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or use --dry-run).")
        self.base = url.rstrip("/") + "/rest/v1"
        self.headers = {"apikey": key, "Authorization": f"Bearer {key}"}

    def _call(self, method, path, body=None, prefer=None):
        headers = {**self.headers, **({"Prefer": prefer} if prefer else {})}
        return request_json(f"{self.base}/{path}", method=method, headers=headers, body=body)

    def select(self, table, **params):
        return self._call("GET", f"{table}?{urlencode(params)}")

    def insert(self, table, row):
        return self._call("POST", table, row, "return=representation")

    def insert_new(self, table, rows, conflict):
        """Inserts rows, skipping ones that already exist. Returns the new rows."""
        return self._call("POST", f"{table}?on_conflict={conflict}", rows,
                          "return=representation,resolution=ignore-duplicates") if rows else []

    def update(self, table, row, **params):
        self._call("PATCH", f"{table}?{urlencode(params)}", row)

    def delete(self, table, **params):
        self._call("DELETE", f"{table}?{urlencode(params)}")

    def rpc(self, fn, **args):
        return self._call("POST", f"rpc/{fn}", args)

"""Sonde (copie de test uniquement) : quelles adresses IP la base voit-elle derrière Supabase ?
Crée une fonction temporaire qui renvoie les en-têtes reçus, l'appelle avec de fausses adresses,
affiche le résultat (adresses masquées sauf les fausses), puis supprime la fonction."""
import json
import os
import re
import sys

import psycopg
import requests

DB = os.environ["TEST_DB_URL"]
ANON = os.environ["TEST_SUPABASE_ANON_KEY"]
if "rqkxmmzvjnxegyymhrtk" not in DB or "fbblzyiotqjmqxexvogs" in DB:
    sys.exit("Cible inattendue")
BASE = "https://rqkxmmzvjnxegyymhrtk.supabase.co"
db = psycopg.connect(DB, autocommit=True)
db.execute("""create or replace function public.pn_sonde_entetes() returns json language sql stable as $$
  select json_build_object(
    'xff', current_setting('request.headers', true)::json ->> 'x-forwarded-for',
    'cf', current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
    'xri', current_setting('request.headers', true)::json ->> 'x-real-ip',
    'tci', current_setting('request.headers', true)::json ->> 'true-client-ip') $$;
  grant execute on function public.pn_sonde_entetes() to anon; notify pgrst, 'reload schema';""")
import time
time.sleep(4)


def masquer(v):
    if not v:
        return v
    return re.sub(r"\b(?!203\.0\.113\.|198\.51\.100\.)(\d+)\.(\d+)\.\d+\.\d+\b", r"\1.\2.x.x", v)


try:
    for nom, h in [("sans rien", {}),
                   ("faux X-Forwarded-For", {"X-Forwarded-For": "203.0.113.7"}),
                   ("faux CF-Connecting-IP", {"CF-Connecting-IP": "198.51.100.9"}),
                   ("les deux faux", {"X-Forwarded-For": "203.0.113.7", "CF-Connecting-IP": "198.51.100.9"})]:
        r = requests.post(f"{BASE}/rest/v1/rpc/pn_sonde_entetes", json={}, timeout=30,
                          headers={"apikey": ANON, "Authorization": f"Bearer {ANON}", **h})
        d = r.json() if r.ok else {"erreur": r.status_code, "texte": r.text[:100]}
        print(f"{nom:24} →", json.dumps({k: masquer(v) for k, v in d.items()}, ensure_ascii=False))
finally:
    db.execute("drop function if exists public.pn_sonde_entetes(); notify pgrst, 'reload schema';")

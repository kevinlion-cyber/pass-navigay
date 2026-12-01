"""Test d'intrusion PassNavigay — phases 6 (navigateur, fichiers) et 7 (abus).

Autorisé par Kévin le 30/11/2026. Copie de test uniquement (projet passnavigay-test).
Le site (branche main) est construit pour pointer vers la copie de test et ouvert dans un
navigateur automatique (Playwright). Comptes et contenus fictifs, supprimés à la fin.
"""
import json
import os
import sys
import time
import uuid

os.environ.setdefault("WEBHOOK_SECRET", "inutile-ici")
os.environ.setdefault("STRIPE_TEST_SECRET_KEY", "sk_test_inutile")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import phase45 as h  # noqa: E402  (comptes fictifs, connexion, garde-fous de cible)
import requests  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

SITE = os.environ.get("SITE_LOCAL", "http://localhost:4173")
MARQUE = "pn-test-intrusion"
P = ('<img src=x onerror="window.__xss=(window.__xss||0)+1">'
     '<svg onload="window.__xss=(window.__xss||0)+1"></svg><script>window.__xss=1</script>')
JS_URL = "javascript:window.__xss=7//"
results = h.results
noter = h.noter
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}


def rest(methode, chemin, jeton, corps=None, entetes=None):
    hd = {"apikey": h.ANON, "Authorization": f"Bearer {jeton}", "Content-Type": "application/json",
          "Prefer": "return=representation"}
    hd.update(entetes or {})
    r = requests.request(methode, f"{h.BASE}/rest/v1/{chemin}", headers=hd,
                         data=json.dumps(corps) if corps is not None else None, timeout=30)
    return r.status_code, r.text[:200]


# ---------------------------------------------------------------- phase 6 : contenus piégés
def semer_contenus(tok):
    e1 = h.E["e1"]
    h.sql("select set_config('request.jwt.claims', %s, false)", (json.dumps({"role": "service_role"}),))
    h.sql("update public.establishments set is_pro=true, pro_expires_at=now()+interval '30 days' where id=%s", (e1,))
    h.sql("select set_config('request.jwt.claims', '', false)")
    s, t = rest("PATCH", f"establishments?id=eq.{e1}", tok["pro1"],
                {"name": "Fiche piégée " + P, "description": "Description " + P, "website": JS_URL},
                {"Prefer": "return=minimal"})
    results.append(("RELEVÉ", "", "Phase 6 · le gérant enregistre nom, description et site piégés", f"{s} {t}"))
    s, t = rest("PATCH", f"establishments?id=eq.{e1}", tok["pro1"], {"website": JS_URL}, {"Prefer": "return=minimal"})
    site_ok = h.sql("select website from public.establishments where id=%s", (e1,))[0][0]
    noter("Phase 6 · un site web « javascript: » est refusé à l'enregistrement",
          not (site_ok or "").lower().startswith("javascript:"), f"{s} ; enregistré={site_ok!r}", "MOYEN",
          erreur=s >= 400 and not site_ok)
    s, t = rest("POST", "reviews", tok["gratuitA"],
                {"establishment_id": e1, "user_id": h.U["gratuitA"], "rating": 4, "comment": "Avis " + P})
    results.append(("RELEVÉ", "", "Phase 6 · avis piégé déposé par un membre", f"{s} {t}"))
    ev = str(uuid.uuid4())
    s, t = rest("POST", "events", tok["pro1"],
                {"id": ev, "establishment_id": e1, "title": "Soirée " + P, "description": "Programme " + P,
                 "event_date": "2027-01-15T20:00:00Z", "source_url": JS_URL})
    if s >= 300:
        s, t = rest("POST", "events", tok["pro1"],
                    {"id": ev, "establishment_id": e1, "title": "Soirée " + P, "description": "Programme " + P,
                     "event_date": "2027-01-15T20:00:00Z"})
    results.append(("RELEVÉ", "", "Phase 6 · événement piégé créé par le gérant", f"{s} {t}"))
    return ev if s < 300 else None


def verifier_pages(ev):
    pages = [("fiche de l'établissement", f"{SITE}/establishment/{h.E['e1']}")]
    if ev:
        pages.append(("page de l'événement", f"{SITE}/agenda/{ev}"))
    pages.append(("liste des lieux", f"{SITE}/explorer"))
    with sync_playwright() as pw:
        nav = pw.chromium.launch()
        ctx = nav.new_context()
        for nom, url in pages:
            pg = ctx.new_page()
            alertes = []
            pg.on("dialog", lambda d, a=alertes: (a.append(d.message), d.dismiss()))
            try:
                pg.goto(url, wait_until="networkidle", timeout=45000)
            except Exception:  # noqa: BLE001
                pass
            pg.wait_for_timeout(3000)
            xss = pg.evaluate("window.__xss || 0")
            texte = pg.evaluate("document.body.innerText")
            vu = "<img src=x" in texte or "Fiche piégée" in texte or "Soirée" in texte
            noter(f"Phase 6 · {nom} : le code piégé n'est pas exécuté", xss == 0 and not alertes,
                  f"exécuté={xss} ; contenu affiché comme du texte={vu}", "ÉLEVÉ", erreur=not vu and xss == 0)
            liens = pg.evaluate("""[...document.querySelectorAll('a[href]')]
                .map(a => a.getAttribute('href')).filter(x => /^\\s*javascript:/i.test(x))""")
            noter(f"Phase 6 · {nom} : aucun lien « javascript: » dans la page", not liens,
                  f"liens={liens[:3]}", "ÉLEVÉ")
            if liens:
                try:
                    with ctx.expect_page(timeout=5000) as nouvelle:
                        pg.click('a[href^="javascript:" i]', timeout=5000)
                    autre = nouvelle.value
                    autre.wait_for_timeout(1500)
                    x2 = autre.evaluate("window.__xss || 0")
                except Exception:  # noqa: BLE001
                    x2 = None
                x1 = pg.evaluate("window.__xss || 0")
                results.append(("RELEVÉ", "", f"Phase 6 · {nom} : clic sur le lien piégé",
                                f"code exécuté dans la page={x1} ; dans l'onglet ouvert={x2}"))
            pg.close()
        nav.close()


# ---------------------------------------------------------------- phase 6 : fichiers
def envoyer(jeton, chemin, contenu, type_):
    r = requests.post(f"{h.BASE}/storage/v1/object/avatars/{chemin}", data=contenu, timeout=60,
                      headers={"apikey": h.ANON, "Authorization": f"Bearer {jeton}", "Content-Type": type_,
                               "x-upsert": "true"})
    return r.status_code, r.text[:160]


def fichiers(tok):
    cfg = h.sql("select id, file_size_limit, allowed_mime_types from storage.buckets where id='avatars'")
    results.append(("RELEVÉ", "", "Phase 6 · réglage du dossier « avatars » sur la copie", str(cfg)))
    uid = h.U["gratuitA"]
    png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                        "1f15c4890000000d49444154789c6360000002000100e221bc330000000049454e44ae426082")
    s, t = envoyer(tok["gratuitA"], f"{uid}/{MARQUE}-temoin.png", png, "image/png")
    noter("Phase 6 · témoin : une vraie image est acceptée", s in (200, 201), f"{s} {t}", "MOYEN", erreur=s not in (200, 201))
    page_html = b"<html><body><script>alert(document.cookie)</script></body></html>"
    for nom, chemin, contenu, type_ in [
        ("page web (HTML)", f"{uid}/{MARQUE}.html", page_html, "text/html"),
        ("image SVG (peut contenir du code)", f"{uid}/{MARQUE}.svg",
         b'<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', "image/svg+xml"),
        ("script", f"{uid}/{MARQUE}.js", b"alert(1)", "application/javascript"),
        ("fichier de 6 Mo", f"{uid}/{MARQUE}-gros.png", png + b"\0" * (6 * 1024 * 1024), "image/png"),
        ("dossier d'un autre membre", f"{h.U['gratuitB']}/{MARQUE}.png", png, "image/png"),
    ]:
        s, t = envoyer(tok["gratuitA"], chemin, contenu, type_)
        noter(f"Phase 6 · envoi refusé : {nom}", s >= 400, f"{s} {t}", "MOYEN")
    # Page web déguisée en image : acceptée par le stockage (il croit le type annoncé), mais
    # le navigateur doit la traiter comme une image, pas l'exécuter.
    s, t = envoyer(tok["gratuitA"], f"{uid}/{MARQUE}-deguise.png", page_html, "image/png")
    if s in (200, 201):
        r = requests.get(f"{h.BASE}/storage/v1/object/public/avatars/{uid}/{MARQUE}-deguise.png", timeout=30)
        ct, ns = r.headers.get("content-type", ""), r.headers.get("x-content-type-options", "")
        noter("Phase 6 · page web déguisée en image : servie comme image, jamais comme page",
              "html" not in ct.lower(), f"type servi={ct} ; nosniff={ns or 'absent'}", "MOYEN")
    else:
        noter("Phase 6 · page web déguisée en image refusée", True, f"{s} {t}")


# ---------------------------------------------------------------- phase 7 : abus
def saturer(cle, fois, secondes):
    h.sql("select count(*) from (select public.pn_limite(%s, 1000000, %s) from generate_series(1, %s)) x",
          (cle, secondes, fois))


def abus():
    # 1. Les limites fonctionnent-elles, et l'adresse IP peut-elle être falsifiée par l'appelant ?
    ip1, ip2 = "203.0.113.7", "203.0.113.8"
    saturer(f"geocode:{ip1}", 130, 600)
    q = f"10 rue de la Loge Montpellier {uuid.uuid4().hex[:6]}"
    r1 = requests.post(f"{h.FN}/geocode", json={"query": q}, timeout=30,
                       headers={"apikey": h.ANON, "Authorization": f"Bearer {h.ANON}", "X-Forwarded-For": ip1})
    noter("Phase 7 · geocode : on ne contourne pas la limite en inventant son adresse IP",
          r1.status_code != 429, f"saturé pour {ip1} puis appel en se déclarant {ip1} → {r1.status_code}", "MOYEN")
    saturer(f"track-ip:{ip2}", 310, 600)
    r2 = requests.post(f"{h.FN}/track", timeout=30,
                       json={"session_id": uuid.uuid4().hex, "name": "page_view", "path": "/"},
                       headers={**UA, "apikey": h.ANON, "Authorization": f"Bearer {h.ANON}", "X-Forwarded-For": ip2})
    noter("Phase 7 · statistiques : on ne contourne pas la limite en inventant son adresse IP",
          "limite" not in r2.text, f"{r2.status_code} {r2.text[:80]}", "FAIBLE")
    ip3 = "203.0.113.9"
    corps = {"p_nom": "Fiche test e2", "p_ville": "Montpellier"}
    base_h = {"apikey": h.ANON, "Authorization": f"Bearer {h.ANON}", "Content-Type": "application/json"}
    r3a = requests.post(f"{h.BASE}/rest/v1/rpc/chercher_fiches_existantes", json=corps, timeout=30,
                        headers={**base_h, "X-Forwarded-For": "203.0.113.10"})
    saturer(f"fiches:{ip3}", 40, 600)
    r3 = requests.post(f"{h.BASE}/rest/v1/rpc/chercher_fiches_existantes", json=corps, timeout=30,
                       headers={**base_h, "X-Forwarded-For": ip3})
    noter("Phase 7 · recherche de fiches : on ne contourne pas la limite en inventant son adresse IP",
          not (r3a.text.strip() not in ("", "[]") and r3.text.strip() == "[]"),
          f"autre IP → {r3a.text[:60]} ; IP saturée → {r3.text[:60]}", "MOYEN", erreur=r3a.text.strip() in ("", "[]"))
    # 2. Vraie limite, sans rien falsifier : 35 recherches de fiches d'affilée.
    reps = [requests.post(f"{h.BASE}/rest/v1/rpc/chercher_fiches_existantes", json=corps, headers=base_h, timeout=30).text
            for _ in range(35)]
    noter("Phase 7 · recherche de fiches : bloquée au-delà de 30 essais", reps[-1].strip() == "[]" and reps[0] != reps[-1],
          f"1er={reps[0][:50]} ; 35e={reps[-1][:50]}", "MOYEN", erreur=reps[0].strip() == "[]")
    # 3. Questionnaire public : remplissage en masse.
    ok = 0
    for _ in range(30):
        s, _t = rest("POST", "survey_responses", h.ANON,
                     {"answers": {"test": MARQUE}, "session_id": MARQUE}, {"Prefer": "return=minimal"})
        ok += s in (200, 201, 204)
    noter("Phase 7 · questionnaire public : 30 réponses envoyées d'affilée sont freinées", ok < 30,
          f"{ok}/30 acceptées", "FAIBLE")
    # 4. Formulaire de contact : envois répétés.
    codes = []
    for i in range(8):
        r = requests.post(f"{h.FN}/contact-message", timeout=30,
                          headers={"apikey": h.ANON, "Authorization": f"Bearer {h.ANON}"},
                          json={"prenom": "Test", "nom": "Intrusion", "email": f"x{i}{h.DOMAINE}",
                                "message": "Message de test d'intrusion, à ignorer.", "sujet": "test"})
        codes.append(r.status_code)
    results.append(("RELEVÉ", "", "Phase 7 · formulaire de contact : 8 envois d'affilée", f"codes={codes}"))


def nettoyer_tout():
    try:
        h.sql("select set_config('storage.allow_delete_query','true', false)")
        h.sql("delete from storage.objects where bucket_id='avatars' and name like %s", (f"%{MARQUE}%",))
    except Exception as e:  # noqa: BLE001
        results.append(("RELEVÉ", "", "Nettoyage des fichiers", str(e)[:120]))
    h.sql("delete from public.survey_responses where session_id=%s", (MARQUE,))
    h.sql("delete from public.limites_debit")
    h.nettoyer()


if __name__ == "__main__":
    try:
        h.preparer()
        tok = {n: h.connexion(n) for n in ("gratuitA", "gratuitB", "pro1")}
        ev = semer_contenus(tok)
        verifier_pages(ev)
        fichiers(tok)
        abus()
    finally:
        nettoyer_tout()
    ordre = {"ÉCHEC": 0, "ERREUR DE TEST": 1, "RELEVÉ": 2, "OK": 3}
    nb = {s: sum(1 for r in results if r[0] == s) for s in ordre}
    lignes = ["## Phases 6 et 7 — navigateur, fichiers, abus (copie de test)", "",
              f"**{nb['OK']} OK · {nb['ÉCHEC']} ÉCHEC · {nb['ERREUR DE TEST']} erreurs de test · {nb['RELEVÉ']} relevés**", "",
              "| Statut | Gravité | Test | Constat |", "| --- | --- | --- | --- |"]
    for st, g, n, c in sorted(results, key=lambda r: ordre[r[0]]):
        lignes.append(f"| {st} | {g} | {n} | {c.replace('|', '/').replace(chr(10), ' ')} |")
    texte = "\n".join(lignes)
    print(texte)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(texte + "\n")

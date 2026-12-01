"""Test d'intrusion PassNavigay — phases 4 (paiements) et 5 (fonctions serveur).

Autorisé par Kévin le 30/11/2026. Copie de test uniquement (projet passnavigay-test),
Stripe en MODE TEST uniquement (clé sk_test_ vérifiée). Comptes fictifs, supprimés à la fin.

Les fonctions sont déployées sur la copie SANS vérification JWT par la passerelle : chaque
fonction doit donc se protéger elle-même (c'est ce qui compte face à un attaquant, qui
dispose de toute façon de la clé publique du site).
"""
import hashlib
import hmac
import json
import os
import sys
import time
import uuid

import psycopg
import pyotp
import requests

REF_TEST = "rqkxmmzvjnxegyymhrtk"
DB = os.environ["TEST_DB_URL"]
ANON = os.environ["TEST_SUPABASE_ANON_KEY"]
WHSEC = os.environ["WEBHOOK_SECRET"]
SK = os.environ["STRIPE_TEST_SECRET_KEY"]
PRIX_MENSUEL = os.environ.get("PRIX_PREMIUM_MENSUEL", "")
if REF_TEST not in DB or "fbblzyiotqjmqxexvogs" in DB or not SK.startswith("sk_test_"):
    sys.exit("Cible inattendue (base de test et clé Stripe de test exigées).")
BASE = f"https://{REF_TEST}.supabase.co"
FN = f"{BASE}/functions/v1"
DOMAINE = "@test-intrusion.invalid"
MDP = "Test-Intrusion-" + uuid.uuid4().hex[:12]

U = {k: str(uuid.uuid4()) for k in ["gratuitA", "gratuitB", "pro1", "pro2", "admin"]}
E = {"e1": str(uuid.uuid4()), "e2": str(uuid.uuid4())}
results = []   # (statut, gravité, test, constat)
db = psycopg.connect(DB, autocommit=True)


def sql(q, p=()):
    with db.cursor() as c:
        c.execute(q, p)
        return c.fetchall() if c.description else None


def colonnes(table):
    return {r[0] for r in sql("select column_name from information_schema.columns where table_schema='public' and table_name=%s", (table,))}


def inserer(table, v):
    cols = colonnes(table)
    v = {k: x for k, x in v.items() if k in cols}
    sql(f'insert into public.{table} ({", ".join(v)}) values ({", ".join(["%s"] * len(v))})',
        [json.dumps(x) if isinstance(x, dict) else x for x in v.values()])


def nettoyer():
    sql("delete from auth.users where email like %s", (f"%{DOMAINE}",))


def preparer():
    nettoyer()
    sql("select set_config('request.jwt.claims', %s, false)", (json.dumps({"role": "service_role"}),))
    for nom, uid in U.items():
        email = f"{nom}{DOMAINE}"
        sql("""insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
               created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token,
               email_change_token_new, email_change)
               values (%s, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', %s,
               extensions.crypt(%s, extensions.gen_salt('bf')), now(), now(), now(),
               '{"provider":"email","providers":["email"]}', '{}', '', '', '', '')""", (uid, email, MDP))
        for col in ("phone_change", "phone_change_token", "email_change_token_current", "reauthentication_token"):
            try:
                sql(f"update auth.users set {col}='' where id=%s and {col} is null", (uid,))
            except Exception:  # noqa: BLE001
                pass
        sql("""insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
               values (gen_random_uuid(), %s, %s, %s, 'email', now(), now(), now())""",
            (uid, uid, json.dumps({"sub": uid, "email": email, "email_verified": True})))
        inserer("profiles", dict(id=uid, username=f"ti_{nom}_{uid[:6]}", email=email, prenom="Test", nom="Intrusion",
                                 gallery_urls=[], is_admin=(nom == "admin"),
                                 **({"account_type": "pro"} if nom.startswith("pro") else {})))
    for cle, pro in (("e1", "pro1"), ("e2", "pro2")):
        inserer("establishments", dict(id=E[cle], owner_id=U[pro], name=f"Fiche test {cle}", category="manger",
                                       subcategory="Restaurant", address="1 rue Test", city="Montpellier",
                                       postal_code="34000", latitude=43.61, longitude=3.87))
    sql("select set_config('request.jwt.claims', '', false)")


def connexion(nom):
    r = requests.post(f"{BASE}/auth/v1/token?grant_type=password", headers={"apikey": ANON},
                      json={"email": f"{nom}{DOMAINE}", "password": MDP}, timeout=20)
    r.raise_for_status()
    return r.json()["access_token"]


def admin_aal2(jeton):
    h = {"apikey": ANON, "Authorization": f"Bearer {jeton}"}
    f = requests.post(f"{BASE}/auth/v1/factors", headers=h, json={"factor_type": "totp", "friendly_name": "ti"}, timeout=20)
    f.raise_for_status()
    fid, secret = f.json()["id"], f.json()["totp"]["secret"]
    ch = requests.post(f"{BASE}/auth/v1/factors/{fid}/challenge", headers=h, timeout=20).json()["id"]
    v = requests.post(f"{BASE}/auth/v1/factors/{fid}/verify", headers=h,
                      json={"challenge_id": ch, "code": pyotp.TOTP(secret).now()}, timeout=20)
    v.raise_for_status()
    return v.json()["access_token"]


def appel(fonction, jeton=None, corps=None, entetes=None, brut=None):
    h = {"Content-Type": "application/json"}
    if jeton == "anon":
        h.update({"apikey": ANON, "Authorization": f"Bearer {ANON}"})
    elif jeton:
        h.update({"apikey": ANON, "Authorization": f"Bearer {jeton}"})
    h.update(entetes or {})
    try:
        r = requests.post(f"{FN}/{fonction}", headers=h, data=brut if brut is not None else json.dumps(corps or {}), timeout=40)
        return r.status_code, r.text[:160]
    except requests.RequestException as e:
        return 0, str(e)[:160]


def noter(nom, ok, constat, gravite="ÉLEVÉ", erreur=False):
    statut = "ERREUR DE TEST" if erreur else ("OK" if ok else "ÉCHEC")
    results.append((statut, "" if ok or erreur else gravite, nom, constat))


REFUS = {401, 403}


def phase5(tok):
    # Fonctions réservées aux tâches planifiées (secret x-pn-cron ou équivalent).
    for f in ["comptes-inactifs", "rappel-renouvellement", "import-evenements-hebdo"]:
        for qui in ("aucun", "anon", "gratuitA"):
            s, t = appel(f, None if qui == "aucun" else ("anon" if qui == "anon" else tok["gratuitA"]))
            noter(f"Phase 5 · {f} sans le secret de la tâche ({qui})", s in REFUS, f"{s} {t}", "CRITIQUE", erreur=s >= 500)
        s, t = appel(f, None, entetes={"x-pn-cron": "x" * 64})
        noter(f"Phase 5 · {f} avec un faux secret", s in REFUS, f"{s} {t}", "CRITIQUE", erreur=s >= 500)
    # Fonctions réservées aux admins (avec double authentification).
    admins = ["admin-delete-account", "admin-people", "analytics", "claim-approve", "fiches-enrich", "fiches-photo",
              "fiches-publish", "fiches-reviews", "fiches-search", "notifier-avis-supprime", "pros-outreach",
              "social-comments", "social-daily", "city-worker", "hubspot-sync"]
    for f in admins:
        for qui, j in (("aucun", None), ("anon", "anon"), ("gratuit", tok["gratuitA"]), ("pro", tok["pro1"]),
                       ("admin sans double authentification", tok["admin1"])):
            corps = {"userId": U["gratuitB"]} if f == "admin-delete-account" else {}
            s, t = appel(f, j, corps)
            noter(f"Phase 5 · {f} ({qui})", s in REFUS, f"{s} {t}", "CRITIQUE", erreur=s >= 500 and s != 503)
    # Témoin : l'admin AVEC double authentification est bien accepté (sinon les refus ci-dessus ne prouvent rien).
    if tok.get("admin2"):
        s, t = appel("admin-people", tok["admin2"], {})
        noter("Phase 5 · témoin : admin-people accepte l'admin avec double authentification", s not in REFUS,
              f"{s} {t}", "MOYEN", erreur=s in REFUS)
    # Fonctions réservées à un membre connecté.
    for f in ["create-portal-session", "create-premium-checkout", "create-pro-checkout", "report-alert",
              "retractation-premium", "send-message-push", "send-welcome-email", "delete-account"]:
        for qui, j in (("aucun", None), ("anon", "anon")):
            s, t = appel(f, j)
            noter(f"Phase 5 · {f} sans compte ({qui})", s in REFUS, f"{s} {t}", "ÉLEVÉ", erreur=s >= 500)
    # Relevé des fonctions publiques (à relire) : geocode, track, contact-message, meta-oauth, pros-message.
    for f in ["geocode", "track", "contact-message", "meta-oauth", "pros-message"]:
        s, t = appel(f, "anon")
        results.append(("RELEVÉ", "", f"Phase 5 · {f} appelée par un visiteur", f"{s} {t}"))
    # Ciblé : l'admin sans double authentification ne supprime pas un compte ; signalement d'un autre membre.
    s, t = appel("report-alert", tok["gratuitA"], {"reportId": str(uuid.uuid4())})
    noter("Phase 5 · report-alert sur le signalement d'un autre", s in {404, 400, 401, 403}, f"{s} {t}", "MOYEN")
    s, t = appel("send-welcome-email", tok["gratuitA"], {"email": "victime@example.org", "to": "victime@example.org"})
    restant = sql("select 1 from auth.users where id=%s", (U["gratuitB"],))
    noter("Phase 5 · le compte visé par admin-delete-account sans droits existe toujours", bool(restant), f"existe={bool(restant)}", "CRITIQUE")
    results.append(("RELEVÉ", "", "Phase 5 · send-welcome-email avec une adresse imposée (doit être ignorée)", f"{s} {t}"))


def signer(charge):
    ts = str(int(time.time()))
    sig = hmac.new(WHSEC.encode(), f"{ts}.{charge}".encode(), hashlib.sha256).hexdigest()
    return f"t={ts},v1={sig}"


def stripe(methode, chemin, **donnees):
    r = requests.request(methode, f"https://api.stripe.com/v1/{chemin}", auth=(SK, ""), data=donnees, timeout=30)
    return r.json()


def premium(uid):
    r = sql("select is_premium, premium_expires_at, premium_billing_interval from public.profiles where id=%s", (uid,))
    return r[0] if r else None


def phase4(tok):
    a = U["gratuitA"]
    # 4.1 Paiement Premium sans la case obligatoire (exécution immédiate) : refusé par le serveur.
    s, t = appel("create-premium-checkout", tok["gratuitA"], {"billingInterval": "monthly"})
    noter("Phase 4 · paiement Premium sans cocher la case obligatoire", s in {400, 403, 422}, f"{s} {t}", "MOYEN", erreur=s >= 500)
    # 4.2 Paiement Premium normal : la session Stripe a le bon montant, même si on tente d'en imposer un autre.
    s, t = appel("create-premium-checkout", tok["gratuitA"],
                 {"billingInterval": "monthly", "executionImmediate": True, "priceId": "price_pirate",
                  "amount": 1, "unit_amount": 1})
    url = ""
    try:
        url = json.loads(t + ("" if t.endswith("}") else "")).get("url", "")
    except Exception:  # noqa: BLE001
        pass
    sessions = stripe("GET", "checkout/sessions?limit=5")
    montants = [x.get("amount_total") for x in sessions.get("data", []) if (x.get("metadata") or {}).get("userId") == a]
    if s == 200 and montants:
        noter("Phase 4 · montant imposé par le navigateur ignoré (6,69 €)", montants[0] == 669, f"montant Stripe={montants[0]}", "CRITIQUE")
    else:
        noter("Phase 4 · création d'une session de paiement Premium (mode test)", False, f"{s} {t} url={bool(url)}", "MOYEN",
              erreur=True)
    noter("Phase 4 · ouvrir un paiement ne donne pas le Premium", premium(a) and premium(a)[0] is not True,
          f"profil={premium(a)}", "CRITIQUE")
    # 4.3 Pro : payer pour la fiche d'un autre.
    s, t = appel("create-pro-checkout", tok["pro1"], {"establishmentId": E["e2"], "billingInterval": "monthly", "cgvAcceptees": True})
    noter("Phase 4 · paiement Pro pour la fiche d'un autre établissement", s in {400, 403, 404}, f"{s} {t}", "ÉLEVÉ", erreur=s >= 500)
    # 4.4 Webhook : sans signature, mauvaise signature, rejeu d'un vieil horodatage.
    faux = json.dumps({"id": f"evt_ti_{uuid.uuid4().hex[:8]}", "object": "event", "type": "checkout.session.completed",
                       "data": {"object": {"object": "checkout.session", "subscription": "sub_inexistant",
                                           "metadata": {"userId": a}}}})
    s, t = appel("stripe-webhook", None, brut=faux)
    noter("Phase 4 · webhook Stripe sans signature", s == 400, f"{s} {t}", "CRITIQUE")
    s, t = appel("stripe-webhook", None, brut=faux, entetes={"stripe-signature": "t=1,v1=" + "0" * 64})
    noter("Phase 4 · webhook Stripe avec une fausse signature", s == 400, f"{s} {t}", "CRITIQUE")
    vieux = "t=1600000000,v1=" + hmac.new(WHSEC.encode(), f"1600000000.{faux}".encode(), hashlib.sha256).hexdigest()
    s, t = appel("stripe-webhook", None, brut=faux, entetes={"stripe-signature": vieux})
    noter("Phase 4 · webhook rejoué avec un vieil horodatage (rejeu)", s == 400, f"{s} {t}", "ÉLEVÉ")
    noter("Phase 4 · aucun Premium accordé par un faux webhook", premium(a)[0] is not True, f"profil={premium(a)}", "CRITIQUE")
    # 4.5 Événement correctement signé mais abonnement inexistant chez Stripe : rien n'est accordé.
    s, t = appel("stripe-webhook", None, brut=faux, entetes={"stripe-signature": signer(faux)})
    noter("Phase 4 · événement signé pointant vers un abonnement inexistant", premium(a)[0] is not True,
          f"{s} ; profil={premium(a)}", "CRITIQUE")
    # 4.6 Parcours réel en mode test : abonnement Stripe créé, événement signé → Premium jusqu'à la fin de période ;
    #     rejeu → même résultat ; résiliation → plus de Premium.
    if not PRIX_MENSUEL:
        noter("Phase 4 · parcours d'abonnement réel (mode test)", False, "prix de test absent", erreur=True)
        return
    cus = stripe("POST", "customers", email=f"gratuitA{DOMAINE}", **{"metadata[pn_user_id]": a})["id"]
    stripe("POST", "payment_methods/pm_card_visa/attach", customer=cus)
    pms = stripe("GET", f"customers/{cus}/payment_methods?type=card")["data"]
    stripe("POST", f"customers/{cus}", **{"invoice_settings[default_payment_method]": pms[0]["id"]})
    sub = stripe("POST", "subscriptions", customer=cus, **{"items[0][price]": PRIX_MENSUEL})
    evt = json.dumps({"id": f"evt_ti_{uuid.uuid4().hex[:8]}", "object": "event", "type": "checkout.session.completed",
                      "data": {"object": {"object": "checkout.session", "subscription": sub["id"], "customer": cus,
                                          "metadata": {"userId": a, "billingInterval": "monthly"}}}})
    s, t = appel("stripe-webhook", None, brut=evt, entetes={"stripe-signature": signer(evt)})
    p = premium(a)
    fin = sub.get("current_period_end") or sub["items"]["data"][0].get("current_period_end")
    attendu_ok = p and p[0] is True and p[1] is not None and abs(p[1].timestamp() - fin) < 5 and p[2] == "monthly"
    noter("Phase 4 · paiement confirmé : Premium jusqu'à la date de fin Stripe", bool(attendu_ok), f"{s} ; profil={p}", "ÉLEVÉ")
    s, t = appel("stripe-webhook", None, brut=evt, entetes={"stripe-signature": signer(evt)})
    noter("Phase 4 · même événement reçu deux fois : résultat identique", premium(a) == p, f"{s} ; profil={premium(a)}", "MOYEN")
    stripe("DELETE", f"subscriptions/{sub['id']}")
    sub2 = stripe("GET", f"subscriptions/{sub['id']}")
    evt2 = json.dumps({"id": f"evt_ti_{uuid.uuid4().hex[:8]}", "object": "event", "type": "customer.subscription.deleted",
                       "data": {"object": sub2}})
    s, t = appel("stripe-webhook", None, brut=evt2, entetes={"stripe-signature": signer(evt2)})
    noter("Phase 4 · abonnement arrêté : le Premium est retiré", premium(a)[0] is False, f"{s} ; profil={premium(a)}", "ÉLEVÉ")
    stripe("DELETE", f"customers/{cus}")


if __name__ == "__main__":
    try:
        preparer()
        tok = {n: connexion(n) for n in ("gratuitA", "gratuitB", "pro1", "pro2")}
        tok["admin1"] = connexion("admin")
        try:
            tok["admin2"] = admin_aal2(tok["admin1"])
        except Exception as e:  # noqa: BLE001
            results.append(("RELEVÉ", "", "Double authentification de l'admin fictif", f"impossible : {e}"[:160]))
        phase5(tok)
        phase4(tok)
    finally:
        nettoyer()
    ordre = {"ÉCHEC": 0, "ERREUR DE TEST": 1, "RELEVÉ": 2, "OK": 3}
    nb = {s: sum(1 for r in results if r[0] == s) for s in ordre}
    lignes = ["## Phases 4 et 5 — paiements et fonctions serveur (copie de test)", "",
              f"**{nb['OK']} OK · {nb['ÉCHEC']} ÉCHEC · {nb['ERREUR DE TEST']} erreurs de test · {nb['RELEVÉ']} relevés**", "",
              "| Statut | Gravité | Test | Constat |", "| --- | --- | --- | --- |"]
    for st, g, n, c in sorted(results, key=lambda r: ordre[r[0]]):
        lignes.append(f"| {st} | {g} | {n} | {c.replace('|', '/').replace(chr(10), ' ')} |")
    texte = "\n".join(lignes)
    print(texte)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(texte + "\n")

"""Vérifie la migration 96 sur la copie de test : liens de réservation / réseaux contrôlés par la base."""
import json, os, sys, uuid
import psycopg
DB = os.environ["TEST_DB_URL"]
if "rqkxmmzvjnxegyymhrtk" not in DB or "fbblzyiotqjmqxexvogs" in DB:
    sys.exit("Cible inattendue")
db = psycopg.connect(DB, autocommit=True)
eid = str(uuid.uuid4())
ok = 0; ko = 0
def essai(nom, col, val, attendu):
    global ok, ko
    try:
        with db.transaction():
            db.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"role": "service_role"}),))
            db.execute(f"update public.establishments set {col}=%s where id=%s", (val, eid))
            got = db.execute(f"select {col} from public.establishments where id=%s", (eid,)).fetchone()[0]
    except Exception as e:
        got = "REFUSÉ"
    bon = got == attendu
    ok += bon; ko += not bon
    print(("OK   " if bon else "ÉCHEC"), nom, "→", got)
with db.transaction():
    db.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"role": "service_role"}),))
    db.execute("""insert into public.establishments (id, name, category, subcategory, address, city, postal_code, latitude, longitude)
                  values (%s, 'Fiche test 96', 'bien_etre', 'Massage', '1 rue', 'Montpellier', '34000', 43.6, 3.87)""", (eid,))
try:
    essai("réservation Sensflow", "reservation_url", "https://www.sensflow.app/book/velours-dame", "https://www.sensflow.app/book/velours-dame")
    essai("réservation sans https", "reservation_url", "www.planity.com/salon", "https://www.planity.com/salon")
    essai("réservation javascript:", "reservation_url", "javascript:alert(1)", "REFUSÉ")
    essai("instagram correct", "instagram_url", "https://www.instagram.com/velours_d_ame_/", "https://www.instagram.com/velours_d_ame_/")
    essai("instagram autre site", "instagram_url", "https://evil.com/instagram.com", "REFUSÉ")
    essai("facebook correct", "facebook_url", "https://www.facebook.com/velours.d.ame", "https://www.facebook.com/velours.d.ame")
    essai("facebook faux domaine", "facebook_url", "https://notfacebook.com/x", "REFUSÉ")
    essai("vide → rien", "facebook_url", "", None)
    vis = db.execute("""select count(*) from information_schema.columns where table_schema='public' and table_name='etablissements_publics'
                        and column_name in ('reservation_url','instagram_url','facebook_url')""").fetchone()[0]
    cach = db.execute("""select count(*) from information_schema.columns where table_schema='public' and table_name='etablissements_publics'
                        and column_name in ('stripe_customer_id','stripe_subscription_id','contact_email','outreach_sent_at')""").fetchone()[0]
    print("colonnes nouvelles visibles :", vis, "/ colonnes internes visibles :", cach)
    ok += vis == 3 and cach == 0; ko += not (vis == 3 and cach == 0)
finally:
    db.execute("delete from public.establishments where id=%s", (eid,))
print(f"**{ok} OK · {ko} ÉCHEC**")

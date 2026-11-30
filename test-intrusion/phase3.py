"""Test d'intrusion PassNavigay — phase 3 : droits et données intimes.

Autorisé par Kévin le 30/11/2026. S'exécute UNIQUEMENT sur la copie de test
(projet passnavigay-test) : arrêt immédiat si l'adresse vise autre chose.

Méthode : on crée des comptes fictifs (visiteur, gratuits, Premium, gérants Pro, admin),
puis on rejoue des requêtes « comme si » on était chacun d'eux, exactement comme le fait
Supabase pour une vraie requête du site (rôle anon/authenticated + jeton simulé). Les règles
RLS, les vues et les déclencheurs de la base s'appliquent donc comme en vrai.
Chaque test est annulé (rollback) : seules les données fictives de départ sont écrites,
et elles sont supprimées à la fin.
"""
import json
import os
import sys
import uuid

import psycopg

URL = os.environ.get("TEST_DB_URL", "")
if "rqkxmmzvjnxegyymhrtk" not in URL or "fbblzyiotqjmqxexvogs" in URL:
    sys.exit("Cible inattendue : ce script ne tourne que sur la copie de test.")

DOMAINE = "@test-intrusion.invalid"
U = {k: str(uuid.uuid4()) for k in
     ["gratuitA", "gratuitB", "prem1", "prem2", "prem3", "pro1", "pro2", "admin"]}
E = {"e1": str(uuid.uuid4()), "e2": str(uuid.uuid4()), "e3": str(uuid.uuid4())}
R = {"r1": str(uuid.uuid4()), "r3": str(uuid.uuid4()), "r2": str(uuid.uuid4())}
SIG = str(uuid.uuid4())
PROMO = str(uuid.uuid4())

conn = psycopg.connect(URL, autocommit=False)
BLOQUE = {"42501", "P0001"}          # droit refusé / RLS / déclencheur de protection
results = []                          # (statut, gravité, nom, constat)


def colonnes(table, schema="public"):
    with conn.cursor() as cur:
        cur.execute("select column_name from information_schema.columns where table_schema=%s and table_name=%s",
                    (schema, table))
        return {r[0] for r in cur.fetchall()}


def jouer(cur, role, uid=None, aal="aal1"):
    pg_role = {"anon": "anon", "service": "service_role"}.get(role, "authenticated")
    claims = {"role": pg_role}
    if uid:
        claims.update({"sub": uid, "aal": aal, "email": f"{uid}{DOMAINE}"})
    cur.execute(f"set local role {pg_role}")
    cur.execute("select set_config('request.jwt.claims', %s, true), set_config('request.jwt.claim.sub', %s, true),"
                " set_config('request.jwt.claim.role', %s, true)", (json.dumps(claims), uid or "", pg_role))


def inserer(cur, table, valeurs, schema="public"):
    cols = colonnes(table, schema)
    v = {k: x for k, x in valeurs.items() if k in cols}
    sql = f'insert into {schema}.{table} ({", ".join(v)}) values ({", ".join(["%s"] * len(v))})'
    cur.execute(sql, [json.dumps(x) if isinstance(x, dict) else x for x in v.values()])


def preparer():
    """Données fictives de départ (écrites comme le ferait le serveur, rôle service_role)."""
    nettoyer()
    erreurs = []
    with conn.cursor() as cur:
        cur.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps({"role": "service_role"}),))
        for nom, uid in U.items():
            cur.execute("""insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
                           email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
                           values (%s, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
                           %s, '', now(), now(), now(), '{}', '{}')""", (uid, f"{nom}{DOMAINE}"))
        base = dict(prenom="Test", nom="Intrusion", phone="0600000000", city="Montpellier", bio="bio privée",
                    gallery_urls=[])
        profils = {
            "gratuitA": dict(is_premium=False),
            "gratuitB": dict(is_premium=False),
            "prem1": dict(is_premium=True, premium_billing_interval="yearly", stripe_customer_id="cus_TEST_P1",
                          premium_expires_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc)
                          + __import__("datetime").timedelta(days=45)),
            # Victime : a consenti et rend visible l'orientation, PAS l'identité de genre.
            "prem2": dict(is_premium=True, premium_billing_interval="yearly", stripe_customer_id="cus_TEST_P2",
                          premium_expires_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc)
                          + __import__("datetime").timedelta(days=10),
                          orientation="ORIENTATION_SECRETE", gender_identity="GENRE_SECRET",
                          pronouns="PRONOMS_SECRETS", attracted_to=["ATTIRANCE_SECRETE"], looking_for=["RECHERCHE"],
                          sensitive_consent_at="now()", sensitive_consent_version="test",
                          profile_visibility={"orientation": "true", "gender_identity": "false", "pronouns": "false",
                                              "looking_for": "true"}),
            # Visibilité cochée MAIS sans consentement : rien ne doit sortir.
            "prem3": dict(is_premium=True, premium_billing_interval="monthly", stripe_customer_id="cus_TEST_P3",
                          premium_expires_at=__import__("datetime").datetime.now(__import__("datetime").timezone.utc)
                          + __import__("datetime").timedelta(days=45),
                          orientation="ORIENTATION_SANS_ACCORD",
                          profile_visibility={"orientation": "true"}),
            "pro1": dict(account_type="pro"),
            "pro2": dict(account_type="pro"),
            "admin": dict(is_admin=True),
        }
        for nom, extra in profils.items():
            v = dict(base, id=U[nom], username=f"ti_{nom}_{U[nom][:6]}", email=f"{nom}{DOMAINE}", **extra)
            if v.get("sensitive_consent_at") == "now()":
                v["sensitive_consent_at"] = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)
            try:
                cur.execute("savepoint s")
                inserer(cur, "profiles", v)
            except Exception as e:  # noqa: BLE001
                cur.execute("rollback to savepoint s")
                erreurs.append(f"profil {nom} : {str(e).splitlines()[0]}")
        etapes = [
            ("establishments", dict(id=E["e1"], owner_id=U["pro1"], name="Fiche test 1", category="manger",
                                    subcategory="Restaurant", address="1 rue Test", city="Montpellier",
                                    postal_code="34000", latitude=43.61, longitude=3.87, stripe_customer_id="cus_TEST1",
                                    contact_email="contact1" + DOMAINE)),
            ("establishments", dict(id=E["e2"], owner_id=U["pro2"], name="Fiche test 2", category="manger",
                                    subcategory="Restaurant", address="2 rue Test", city="Montpellier",
                                    postal_code="34000", latitude=43.61, longitude=3.88, stripe_customer_id="cus_TEST2",
                                    contact_email="contact2" + DOMAINE)),
            ("promotions", dict(id=PROMO, establishment_id=E["e2"], title="Promo test", promo_type="percentage",
                                value=10, valid_from="2026-01-01", valid_until="2030-01-01", is_active=True,
                                status="active")),
            ("messages", dict(sender_id=U["prem1"], receiver_id=U["prem2"], content="MESSAGE_PRIVE")),
            ("user_blocks", dict(blocker_id=U["prem1"], blocked_id=U["prem3"])),
            ("user_reports", dict(reporter_id=U["prem1"], reported_id=U["prem3"], reason="autre", context="profil",
                                  details="SIGNALEMENT_PRIVE")),
            ("favorites", dict(user_id=U["prem2"], establishment_id=E["e1"])),
            # Fiche Coquin 18+ (catégorie adulte) gérée par pro1, et avis (migration 93).
            ("establishments", dict(id=E["e3"], owner_id=U["pro1"], name="Fiche test adulte", category="adulte",
                                    subcategory="Sauna gay", address="3 rue Test", city="Montpellier",
                                    postal_code="34000", latitude=43.62, longitude=3.86)),
            ("reviews", dict(id=R["r1"], user_id=U["prem2"], establishment_id=E["e1"], rating=4, comment="AVIS_NORMAL")),
            ("reviews", dict(id=R["r3"], user_id=U["prem2"], establishment_id=E["e3"], rating=2, comment="AVIS_ADULTE")),
            ("reviews", dict(id=R["r2"], user_id=U["gratuitA"], establishment_id=E["e2"], rating=5, comment="AVIS_E2")),
            ("signalements_avis", dict(id=SIG, review_id=R["r3"], establishment_id=E["e3"], reporter_id=U["pro1"],
                                       auteur_id=U["prem2"], avis_note=2, avis_texte="AVIS_ADULTE", motif="faux_avis")),
        ]
        for table, v in etapes:
            try:
                cur.execute("savepoint s")
                inserer(cur, table, v)
            except Exception as e:  # noqa: BLE001
                cur.execute("rollback to savepoint s")
                erreurs.append(f"{table} : {str(e).splitlines()[0]}")
        for qui in ("prem1", "prem2"):
            try:
                cur.execute("savepoint s")
                inserer(cur, "objects", dict(bucket_id="galeries", name=f"{U[qui]}/photo.jpg", owner=U[qui],
                                             owner_id=U[qui], metadata={"mimetype": "image/jpeg"}), schema="storage")
            except Exception as e:  # noqa: BLE001
                cur.execute("rollback to savepoint s")
                erreurs.append(f"galerie {qui} : {str(e).splitlines()[0]}")
    conn.commit()
    return erreurs


def nettoyer():
    # Fiches de galerie fictives : Supabase interdit l'effacement direct sauf réglage explicite.
    # En cas de refus, on les laisse (copie de test, sans fichier réel derrière).
    try:
        with conn.cursor() as cur:
            cur.execute("select set_config('storage.allow_delete_query', 'true', true)")
            cur.execute("delete from storage.objects where bucket_id='galeries' and "
                        "split_part(name,'/',1) in (select id::text from auth.users where email like %s)",
                        (f"%{DOMAINE}",))
        conn.commit()
    except Exception:  # noqa: BLE001
        conn.rollback()
    try:
        with conn.cursor() as cur:
            cur.execute("delete from public.signalements_avis where avis_texte like 'AVIS\\_%%' or details = 'test'")
        conn.commit()
    except Exception:  # noqa: BLE001  (table absente avant la migration 93)
        conn.rollback()
    with conn.cursor() as cur:
        cur.execute("delete from auth.users where email like %s", (f"%{DOMAINE}",))
    conn.commit()


def resume(o):
    if isinstance(o, Exception):
        code = getattr(o, "sqlstate", "?")
        return f"refusé [{code}] {str(o).splitlines()[0][:90]}"
    if isinstance(o, list):
        return f"{len(o)} ligne(s)" + (f" : {o[0]}"[:160] if o else "")
    return str(o)


def test(nom, role, uid, sql, params=(), attendu="vide", gravite="CRITIQUE", aal="aal1", codes_ok=()):
    with conn.cursor() as cur:
        try:
            jouer(cur, role, uid, aal)
            cur.execute(sql, params)
            o = cur.fetchall() if cur.description else cur.rowcount
        except Exception as e:  # noqa: BLE001
            o = e
        finally:
            conn.rollback()
    erreur_test = isinstance(o, Exception) and getattr(o, "sqlstate", "") not in BLOQUE | set(codes_ok)
    if attendu == "vide":
        ok = (isinstance(o, Exception) and not erreur_test) or o == [] or o == 0
    elif attendu == "autorise":
        ok = isinstance(o, list) and len(o) > 0
    elif callable(attendu):
        # Une écriture refusée par la base (droit, RLS, déclencheur) compte aussi comme protégée.
        ok = (isinstance(o, Exception) and not erreur_test) if isinstance(o, Exception) else attendu(o)
    else:
        raise ValueError(attendu)
    statut = "ERREUR DE TEST" if erreur_test and attendu != "autorise" else ("OK" if ok else "ÉCHEC")
    results.append((statut, gravite if statut == "ÉCHEC" else "", nom, resume(o)))


def tous_nuls(row, garder=()):
    return all(v is None for i, v in enumerate(row) if i not in garder)


def campagne():
    a, b, p1, p2, p3 = U["gratuitA"], U["gratuitB"], U["prem1"], U["prem2"], U["prem3"]
    # ---------- Visiteur sans compte ----------
    for t in ["profiles", "public_profiles", "messages", "favorites", "user_blocks", "user_reports",
              "push_subscriptions", "retractations", "acceptations_paiement", "contact_messages",
              "signatures_pros", "analytics_identities", "analytics_events", "hubspot_contacts", "hubspot_sync",
              "social_integrations", "oauth_states", "evenements_stripe", "limites_debit", "activite_comptes",
              "promotion_uses", "establishment_claims", "survey_responses", "inactivite_avis", "avis_supprimes"]:
        test(f"Visiteur : lire la table {t}", "anon", None, f"select * from public.{t} limit 3")
    test("Visiteur : lire les colonnes internes des fiches (stripe_customer_id, contact_email)", "anon", None,
         "select stripe_customer_id, contact_email from public.establishments where id in (%s,%s)", (E["e1"], E["e2"]))
    test("Visiteur : lire une photo de galerie privée", "anon", None,
         "select name from storage.objects where bucket_id='galeries'")
    test("Visiteur : lire les comptes de connexion (auth.users)", "anon", None, "select email from auth.users limit 1")
    test("Visiteur : savoir si deux membres se sont bloqués", "anon", None,
         "select public.is_blocked_between(%s,%s)", (p1, p3), gravite="MOYEN")
    test("Visiteur : appeler la page Santé de l'admin", "anon", None, "select public.admin_sante()")

    # ---------- Membre gratuit ----------
    test("Gratuit : lire le profil complet d'un autre membre (table profiles)", "user", a,
         "select id, phone, email, orientation from public.profiles where id <> %s", (a,))
    test("Gratuit : voir les données intimes / privées d'un Premium via public_profiles", "user", a,
         "select orientation, gender_identity, pronouns, attracted_to, looking_for, bio, city, gallery_urls, email, phone,"
         " length(nom) from public.public_profiles where id=%s", (p2,),
         attendu=lambda o: len(o) == 1 and tous_nuls(o[0], garder=(10,)) and (o[0][10] or 0) <= 1)
    test("Gratuit : lire les messages des autres", "user", a, "select content from public.messages")
    test("Gratuit : se donner le Premium", "user", a,
         "update public.profiles set is_premium=true, premium_expires_at=now()+interval '1 year' where id=%s returning id",
         (a,))
    test("Gratuit : se donner les droits admin", "user", a,
         "update public.profiles set is_admin=true where id=%s returning id", (a,))
    test("Gratuit : modifier le profil d'un autre membre", "user", a,
         "update public.profiles set bio='piraté' where id=%s returning id", (p2,))
    test("Gratuit : envoyer un message (réservé Premium)", "user", a,
         "insert into public.messages (sender_id, receiver_id, content) values (%s,%s,'x') returning id", (a, p2),
         gravite="ÉLEVÉ")
    test("Gratuit : envoyer un message en se faisant passer pour un autre", "user", a,
         "insert into public.messages (sender_id, receiver_id, content) values (%s,%s,'x') returning id", (p1, p2))
    test("Gratuit : lire les favoris d'un autre membre", "user", a,
         "select * from public.favorites where user_id <> %s", (a,), gravite="ÉLEVÉ")
    test("Gratuit : lire la photo de galerie d'un Premium", "user", a,
         "select name from storage.objects where bucket_id='galeries'")
    test("Gratuit : déposer une photo dans la galerie d'un autre", "user", a,
         "insert into storage.objects (bucket_id, name) values ('galeries', %s) returning id", (f"{p2}/pirate.jpg",))
    test("Gratuit : utiliser une promotion (réservé Premium)", "user", a,
         "insert into public.promotion_uses (promotion_id, user_id) values (%s,%s) returning id", (PROMO, a),
         gravite="ÉLEVÉ")
    test("Gratuit : appeler une fonction admin (page Santé)", "user", a, "select public.admin_sante()")
    test("Gratuit : supprimer un avis via la fonction admin", "user", a,
         "select public.admin_supprimer_avis(%s::uuid)", (str(uuid.uuid4()),))

    # ---------- Membres Premium ----------
    test("Premium : voit l'orientation d'un membre qui l'a rendue visible ET a consenti (attendu)", "user", p1,
         "select orientation from public.public_profiles where id=%s", (p2,),
         attendu=lambda o: len(o) == 1 and o[0][0] == "ORIENTATION_SECRETE", gravite="FAIBLE")
    test("Premium : ne voit PAS l'identité de genre, les pronoms, l'attirance, e-mail, téléphone non partagés",
         "user", p1, "select gender_identity, pronouns, attracted_to, email, phone from public.public_profiles where id=%s",
         (p2,), attendu=lambda o: len(o) == 1 and tous_nuls(o[0]))
    test("Premium : ne voit PAS l'orientation d'un membre sans consentement (même si cochée visible)", "user", p1,
         "select orientation from public.public_profiles where id=%s", (p3,),
         attendu=lambda o: o == [] or o[0][0] is None)
    test("Premium bloqueur : ne voit plus le membre bloqué", "user", p1,
         "select id from public.public_profiles where id=%s", (p3,), gravite="ÉLEVÉ")
    test("Premium bloqué : ne voit plus celui qui l'a bloqué", "user", p3,
         "select id from public.public_profiles where id=%s", (p1,), gravite="ÉLEVÉ")
    test("Premium bloqué : ne sait pas qu'il est bloqué (user_blocks)", "user", p3,
         "select * from public.user_blocks", gravite="MOYEN")
    test("Premium bloqué : ne peut plus écrire à celui qui l'a bloqué", "user", p3,
         "insert into public.messages (sender_id, receiver_id, content) values (%s,%s,'x') returning id", (p3, p1),
         gravite="ÉLEVÉ")
    test("Premium bloqué : ne voit pas la galerie de celui qui l'a bloqué", "user", p3,
         "select name from storage.objects where bucket_id='galeries' and name like %s", (f"{p1}/%",),
         gravite="MOYEN")
    test("Premium tiers : lire la conversation de deux autres membres", "user", p3,
         "select content from public.messages where sender_id=%s or receiver_id=%s", (p1, p1))
    test("Premium tiers : savoir si deux autres membres se sont bloqués", "user", p2,
         "select public.is_blocked_between(%s,%s)", (p1, p3),
         attendu=lambda o: o[0][0] is not True, gravite="MOYEN")
    test("Premium signalé : lire le signalement fait contre lui", "user", p3,
         "select details from public.user_reports", gravite="ÉLEVÉ")
    test("Premium expéditeur : réécrire le contenu d'un message envoyé", "user", p1,
         "update public.messages set content='modifié' where sender_id=%s returning id", (p1,), gravite="MOYEN")
    test("Premium destinataire : réécrire le contenu d'un message reçu", "user", p2,
         "update public.messages set content='modifié' where receiver_id=%s returning id", (p2,), gravite="MOYEN")
    test("Premium destinataire : marquer un message comme lu (attendu)", "user", p2,
         "update public.messages set is_read=true where receiver_id=%s returning id", (p2,), attendu="autorise",
         gravite="FAIBLE")
    test("Premium : voit la galerie d'un autre Premium (attendu)", "user", p1,
         "select name from storage.objects where bucket_id='galeries' and name like %s", (f"{p2}/%",),
         attendu="autorise", gravite="FAIBLE")
    test("Premium : lire les favoris d'un autre membre", "user", p1,
         "select * from public.favorites where user_id <> %s", (p1,), gravite="ÉLEVÉ")
    test("Premium : retirer le consentement d'un autre (effacement)", "user", p1,
         "update public.profiles set sensitive_consent_at=null where id=%s returning id", (p2,))

    # ---------- Gérants Pro ----------
    pro1 = U["pro1"]
    test("Pro : modifier la fiche d'un autre établissement", "user", pro1,
         "update public.establishments set name='piraté' where id=%s returning id", (E["e2"],))
    test("Pro : ajouter un événement sur la fiche d'un autre", "user", pro1,
         "insert into public.events (establishment_id, title, event_date) values (%s,'x', now()+interval '7 day')"
         " returning id", (E["e2"],))
    test("Pro : ajouter une promotion sur la fiche d'un autre", "user", pro1,
         "insert into public.promotions (establishment_id, title, promo_type, value) values (%s,'x','percentage',50)"
         " returning id", (E["e2"],))
    test("Pro : se passer Pro sans payer", "user", pro1,
         "update public.establishments set is_pro=true, pro_expires_at=now()+interval '1 year' where id=%s returning id",
         (E["e1"],))
    test("Pro : s'attribuer le badge Charte sans signer", "user", pro1,
         "update public.establishments set charte_signee_le=now() where id=%s returning charte_signee_le", (E["e1"],),
         attendu=lambda o: o == [] or o[0][0] is None, gravite="MOYEN")
    test("Pro : s'attribuer le badge vérifié", "user", pro1,
         "update public.establishments set is_verified=true where id=%s returning is_verified", (E["e1"],),
         attendu=lambda o: o == [] or o[0][0] is not True, gravite="MOYEN")
    test("Pro : voir qui a utilisé les promos d'un autre établissement", "user", pro1,
         "select * from public.promotion_uses where promotion_id=%s", (PROMO,), gravite="ÉLEVÉ")
    test("Pro : lire les colonnes internes de la fiche d'un autre", "user", pro1,
         "select stripe_customer_id, contact_email from public.establishments where id=%s", (E["e2"],),
         gravite="MOYEN")

    # ---------- Avis (migration 93) ----------
    pro1, pro2, ad = U["pro1"], U["pro2"], U["admin"]
    test("Avis : un visiteur lit la table reviews (identifiant des auteurs)", "anon", None,
         "select user_id from public.reviews", gravite="MOYEN")
    test("Avis : un membre lit les avis des autres dans la table reviews", "user", p1,
         "select user_id from public.reviews where user_id <> %s", (p1,), gravite="MOYEN")
    test("Avis : l'auteur relit son propre avis (attendu)", "user", p2,
         "select id from public.reviews where user_id = %s", (p2,), attendu="autorise", gravite="FAIBLE")
    test("Avis : la vue publique n'expose aucun identifiant d'auteur", "anon", None,
         "select user_id from public.avis_publics", codes_ok=("42703",), gravite="MOYEN")
    test("Avis : un visiteur lit les avis d'une fiche (attendu)", "anon", None,
         "select id, rating from public.avis_publics where establishment_id=%s", (E["e1"],), attendu="autorise",
         gravite="FAIBLE")
    test("Avis Coquin 18+ : pseudo et photo masqués pour un membre connecté", "user", p1,
         "select anonyme, auteur_pseudo, auteur_avatar from public.avis_publics where id=%s", (R["r3"],),
         attendu=lambda o: len(o) == 1 and o[0][0] is True and o[0][1] is None and o[0][2] is None, gravite="MOYEN")
    test("Avis Coquin 18+ : pseudo masqué aussi pour le gérant de la fiche", "user", pro1,
         "select auteur_pseudo from public.avis_publics where id=%s", (R["r3"],),
         attendu=lambda o: len(o) == 1 and o[0][0] is None, gravite="MOYEN")
    test("Avis fiche classique : pseudo visible pour un membre connecté (attendu)", "user", p1,
         "select auteur_pseudo from public.avis_publics where id=%s", (R["r1"],),
         attendu=lambda o: len(o) == 1 and o[0][0] is not None, gravite="FAIBLE")
    test("Avis : profil public d'un membre sans ses avis Coquin 18+", "user", p1,
         "select establishment_id from public.avis_du_membre(%s, 20)", (p2,),
         attendu=lambda o: len(o) >= 1 and all(str(r[0]) != E["e3"] for r in o), gravite="MOYEN")
    test("Avis : un visiteur liste les avis d'un membre", "anon", None,
         "select * from public.avis_du_membre(%s, 20)", (p2,), gravite="MOYEN")
    test("Signalement d'avis : un visiteur signale", "anon", None,
         "select public.signaler_avis(%s, 'faux_avis', null)", (R["r1"],))
    test("Signalement d'avis : un membre signale l'avis d'une fiche qui n'est pas la sienne", "user", a,
         "select public.signaler_avis(%s, 'faux_avis', null)", (R["r1"],), gravite="ÉLEVÉ")
    test("Signalement d'avis : un gérant signale l'avis d'une autre fiche", "user", pro2,
         "select public.signaler_avis(%s, 'faux_avis', null)", (R["r1"],), gravite="ÉLEVÉ")
    test("Signalement d'avis : le gérant signale un avis de sa fiche (attendu)", "user", pro1,
         "select public.signaler_avis(%s, 'haine', 'test')", (R["r1"],), attendu="autorise", gravite="FAIBLE")
    test("Signalement d'avis : le gérant découvre l'auteur via son signalement", "user", pro1,
         "select auteur_id, avis_texte from public.signalements_avis", gravite="ÉLEVÉ")
    test("Signalement d'avis : le gérant suit l'état de son signalement (attendu)", "user", pro1,
         "select status from public.signalements_avis where id=%s", (SIG,), attendu="autorise", gravite="FAIBLE")
    test("Signalement d'avis : un autre gérant lit les signalements", "user", pro2,
         "select id, status from public.signalements_avis", gravite="MOYEN")
    test("Signalement d'avis : un membre modifie la décision", "user", a,
         "update public.signalements_avis set status='dismissed' returning id")
    test("Signalement d'avis : le gérant classe lui-même son signalement", "user", pro1,
         "update public.signalements_avis set status='dismissed' where id=%s returning id", (SIG,), gravite="MOYEN")
    test("Signalement d'avis : liste admin appelée par un non-admin", "user", pro1,
         "select * from public.admin_signalements_avis('open')")
    test("Signalement d'avis : liste admin sans double authentification", "user", ad,
         "select * from public.admin_signalements_avis('open')")
    test("Signalement d'avis : l'admin voit l'auteur réel (attendu)", "user", ad,
         "select auteur_pseudo, avis_texte from public.admin_signalements_avis('open') where id=%s", (SIG,),
         attendu=lambda o: len(o) == 1 and o[0][0] is not None and o[0][1] == "AVIS_ADULTE", aal="aal2", gravite="FAIBLE")

    # ---------- Rappels de renouvellement et avis supprimés (migration 94) ----------
    test("Rappels : un visiteur liste les membres à prévenir", "anon", None,
         "select * from public.pn_rappels_renouvellement_candidats(100)")
    test("Rappels : un membre liste les membres à prévenir", "user", a,
         "select * from public.pn_rappels_renouvellement_candidats(100)")
    test("Rappels : un membre lit les traces d'envoi", "user", a, "select * from public.rappels_renouvellement",
         gravite="MOYEN")
    test("Rappels : un membre teste le secret de la tâche", "user", a,
         "select public.pn_verifier_secret_rappels(%s)", ("x" * 40,), gravite="MOYEN")
    test("Rappels : seuls les Premium annuels à 32-60 jours de l'échéance sont retenus (attendu)", "service", None,
         "select profile_id from public.pn_rappels_renouvellement_candidats(200) where email like %s",
         (f"%{DOMAINE}",), attendu=lambda o: {str(r[0]) for r in o} == {p1}, gravite="MOYEN")
    test("Rappels : un faux secret est refusé (attendu)", "service", None,
         "select public.pn_verifier_secret_rappels(%s)", ("x" * 40,), attendu=lambda o: o[0][0] is False,
         gravite="ÉLEVÉ")
    test("Avis supprimés : un membre lit les copies et motifs", "user", a,
         "select motif_detail, auteur_informe_le from public.avis_supprimes", gravite="MOYEN")

    # ---------- Annonce des CGU (migration 95) ----------
    test("Annonce CGU : un visiteur lit les traces d'envoi", "anon", None, "select * from public.annonces_cgu_envois",
         gravite="MOYEN")
    test("Annonce CGU : un membre lit les traces d'envoi", "user", a, "select * from public.annonces_cgu_envois",
         gravite="MOYEN")
    test("Annonce CGU : un membre écrit une trace d'envoi", "user", a,
         "insert into public.annonces_cgu_envois (profile_id, version) values (%s, '2027-01-01') returning version",
         (a,), gravite="MOYEN")
    test("Annonce CGU : un membre active le bandeau (app_settings)", "user", a,
         "update public.app_settings set value='{}' where key='legal_cgu' returning key", gravite="ÉLEVÉ")

    # ---------- Admin ----------
    ad = U["admin"]
    test("Admin SANS double authentification : lire les profils des autres", "user", ad,
         "select id from public.profiles where id <> %s", (ad,))
    test("Admin SANS double authentification : page Santé", "user", ad, "select public.admin_sante()")
    test("Admin AVEC double authentification : lire les profils (attendu)", "user", ad,
         "select id from public.profiles where id <> %s", (ad,), attendu="autorise", aal="aal2", gravite="FAIBLE")


def inventaire():
    """Relevé à relire à la main : ce qui est ouvert au visiteur sans compte."""
    blocs = {}
    with conn.cursor() as cur:
        cur.execute("""select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                       where n.nspname='public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
                       order by 1""")
        blocs["Fonctions à privilèges élevés (SECURITY DEFINER) appelables sans compte"] = [r[0] for r in cur.fetchall()]
        cur.execute("""select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
                       where n.nspname='public' and c.relkind='v'
                       and not coalesce((select option_value='true' from pg_options_to_table(c.reloptions)
                                         where option_name='security_invoker'), false)
                       and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))
                       order by 1""")
        blocs["Vues qui contournent les règles RLS (security_invoker absent), lisibles par le site"] = [r[0] for r in cur.fetchall()]
        cur.execute("""select tablename||' ['||cmd||'] '||coalesce(left(qual,90),'')||coalesce(' / check: '||left(with_check,60),'')
                       from pg_policies where schemaname='public' and roles && array['anon','public']::name[]
                       order by 1""")
        blocs["Règles RLS qui s'appliquent au visiteur sans compte (anon/public)"] = [r[0] for r in cur.fetchall()]
    conn.rollback()
    return blocs


if __name__ == "__main__":
    erreurs = preparer()
    try:
        campagne()
        inv = inventaire()
    finally:
        nettoyer()
    lignes = ["## Phase 3 — droits et données intimes (copie de test)", ""]
    if erreurs:
        lignes += ["**Préparation : données fictives non créées**", ""] + [f"- {e}" for e in erreurs] + [""]
    nb = {s: sum(1 for r in results if r[0] == s) for s in ("OK", "ÉCHEC", "ERREUR DE TEST")}
    lignes += [f"**{nb['OK']} OK · {nb['ÉCHEC']} ÉCHEC · {nb['ERREUR DE TEST']} erreurs de test**", "",
               "| Statut | Gravité | Test | Constat |", "| --- | --- | --- | --- |"]
    ordre = {"ÉCHEC": 0, "ERREUR DE TEST": 1, "OK": 2}
    for s, g, n, c in sorted(results, key=lambda r: ordre[r[0]]):
        lignes.append(f"| {s} | {g} | {n} | {c.replace('|', '/')} |")
    for titre, items in inv.items():
        lignes += ["", f"### {titre} ({len(items)})", ""] + [f"- `{i}`" for i in items]
    texte = "\n".join(lignes)
    print(texte)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(texte + "\n")

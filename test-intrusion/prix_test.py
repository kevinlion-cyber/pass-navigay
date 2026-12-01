"""Crée (une fois) ou retrouve les prix Stripe de TEST utilisés par les phases 4 et 5."""
import os
import sys

import requests

SK = os.environ["STRIPE_TEST_SECRET_KEY"]
if not SK.startswith("sk_test_"):
    sys.exit("Clé Stripe non test")


def api(m, chemin, **d):
    r = requests.request(m, f"https://api.stripe.com/v1/{chemin}", auth=(SK, ""), data=d if m == "POST" else None,
                         params=d if m == "GET" else None, timeout=30)
    r.raise_for_status()
    return r.json()


def prix(cle, nom, montant, intervalle):
    trouve = api("GET", "prices", **{"lookup_keys[]": cle, "active": "true"})["data"]
    if trouve:
        return trouve[0]["id"]
    produit = api("POST", "products", name=nom)["id"]
    return api("POST", "prices", product=produit, currency="eur", unit_amount=montant,
               **{"recurring[interval]": intervalle, "lookup_key": cle})["id"]


print("premium_mensuel=" + prix("pn_premium_mensuel", "Pass Premium Mensuel", 669, "month"))
print("pro_mensuel=" + prix("pn_pro_mensuel", "Pass Pro Mensuel", 6900, "month"))
print("premium_annuel=" + prix("pn_ti_premium_annuel", "Pass Premium Annuel (test)", 6900, "year"))
print("pro_annuel=" + prix("pn_ti_pro_annuel", "Pass Pro Annuel (test)", 69000, "year"))

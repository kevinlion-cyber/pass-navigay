# Test d'intrusion — copie de test

Branche de travail du test d'intrusion autorisé par Kévin le 30/11/2026 (plan : document
« Plan de test d'intrusion PassNavigay »). Ne jamais fusionner dans main.

- `.github/workflows/copie-test.yml` installe la base de TEST (projet `passnavigay-test`).
- Secret GitHub requis : `TEST_DB_URL` (chaîne « Session pooler » du projet de test).
- Relancer : modifier `declencheur.txt`.

### Consignes JS:

- Si probleme de version pnpm, utiliser `corepack enable pnpm` qui devrait automatiquement utiliser la bonne version
- Ne pas modifier les classes qui ont un commentaire: `// WARN: Should not be changed during the exercise
`
- Pour lancer les tests: `pnpm test`
  - integration only in watch mode `pnpm test:integration`
  - unit only in watch mode `pnpm test:unit`

---

### Architecture

| Couche | Fichiers | Rôle |
|---|---|---|
| HTTP | `src/controllers` | valide la requête, appelle le service, répond |
| Services | `src/services/impl` | charge la commande, applique les décisions (notification, puis sauvegarde) |
| Domaine | `src/domain/product-rules.ts` | décide : fonctions pures, sans base de données, notification ni horloge |
| Données | `src/repositories` | seul code applicatif qui exécute des requêtes SQL |

### Non-régression

Les tests HTTP ont été écrits **avant** le refactoring et passent sur le code d'origine : `git checkout 1d72efc && pnpm test`.
Leur contenu n'a pas changé depuis (le fichier a seulement été renommé).

### Questions pour le métier

Ces comportements existaient déjà. Ils sont conservés et couverts par des tests, sauf mention contraire :

- Un produit EXPIRABLE en rupture de stock mais **non expiré** envoie une notification d'expiration. Est-ce voulu ?
- Un produit SEASONAL perd son stock réel **avant** le début de sa saison si son délai de réapprovisionnement dépasse la fin de saison. Est-ce voulu ?
- Si le traitement échoue au milieu d'une commande, les produits déjà traités restent décrémentés, et relancer la commande les décrémente à nouveau. Que faut-il faire ? (non testé)
- Une commande inexistante renvoie une erreur 500. Faut-il renvoyer une 404 ?

### Ce que j'ai choisi de ne pas faire

- **Une classe par type de produit** : trois fonctions courtes sont plus simples à lire.
- **Un bus d'événements** : trois notifications synchrones n'en ont pas besoin.
- **Une architecture hexagonale complète** : les repositories n'ont qu'une implémentation, une interface n'apporterait rien ici.
- **Une transaction par commande** : elle changerait le comportement en cas d'échec, c'est d'abord une question métier.

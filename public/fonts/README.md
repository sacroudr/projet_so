# Polices intégrées au PDF généré

| Fichier             | Rôle                                     |
| ------------------- | ---------------------------------------- |
| `Arimo-Regular.ttf` | corps du tableau, en-têtes, pied de page |
| `Arimo-Bold.ttf`    | titre « LISTE DE COMPTAGE », intitulés   |
| `OFL.txt`           | licence                                  |

- Source : dépôt officiel Google Fonts <https://github.com/googlefonts/arimo>, dossier `fonts/ttf/` (v1.33, branche `main`, récupéré le 26/11/2026).
- Licence : **SIL Open Font License 1.1** (Arimo a été relicencié d'Apache 2.0 vers l'OFL en 2020). L'OFL autorise l'intégration dans des PDF et la redistribution avec le logiciel, à condition de conserver `OFL.txt`.
- Arimo a les mêmes métriques qu'Arial / Liberation Sans : les largeurs de troncature restent celles de DBS.
- Statiques (et non la police variable `Arimo[wght].ttf` de google/fonts) car pdf-lib + fontkit n'instancient pas les axes variables.

SHA-256 :

```
41b22bc8f0b51f932825d37bc55b5eb6ba67dfe599a626e4aff2b43b624f9f8c  Arimo-Regular.ttf
d7a8b187cf8444d4cfee102e8eae9e3043682fd5106d5d33ed677fe268a0e2ba  Arimo-Bold.ttf
```

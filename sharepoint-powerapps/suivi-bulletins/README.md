# Suivi des bulletins d'adhésion (SharePoint + Power Apps)

Application pour l'équipe production. Elle suit chaque bulletin d'adhésion papier envoyé par le réseau commercial, depuis sa réception physique jusqu'aux archives, ou jusqu'à sa résiliation.

Elle tourne sur un site SharePoint moderne : les données sont dans des listes SharePoint, l'écran est une application canvas Power Apps intégrée dans une page du site, et Power Automate gère les rappels et la résiliation au bout de 6 mois de suspension. Aucune licence premium n'est nécessaire.

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `01-sharepoint/Creer-Listes.ps1` | crée les 3 listes, leurs colonnes, index et vues |
| `02-powerapps/App.Formulas.pfx` | formules globales : étapes, transitions, couleurs, délais |
| `02-powerapps/scrAccueil.pa.yaml` | tableau de bord : compteurs par étape, alertes |
| `02-powerapps/scrListe.pa.yaml` | liste des dossiers, recherche et filtres |
| `02-powerapps/scrReception.pa.yaml` | saisie de la réception d'un bulletin |
| `02-powerapps/scrDetail.pa.yaml` | fiche du dossier, passage d'étape, historique |
| `03-power-automate/Flux.md` | les 3 flux à créer, pas à pas |

## Le parcours d'un bulletin

```mermaid
stateDiagram-v2
    [*] --> Recu: réception physique
    Recu --> AcceptationTechnique
    AcceptationTechnique --> VisiteMedicale: volet décès + VM requise
    AcceptationTechnique --> AttenteEncaissement: pas de VM
    VisiteMedicale --> AttenteEncaissement: résultat favorable
    AttenteEncaissement --> PoliceEditee: prime encaissée
    PoliceEditee --> TransmisArchives
    TransmisArchives --> Archive
    Archive --> [*]

    Recu --> Suspendu
    AcceptationTechnique --> Suspendu
    VisiteMedicale --> Suspendu
    AttenteEncaissement --> Suspendu
    Suspendu --> AcceptationTechnique: reprise au statut d'avant
    Suspendu --> Resilie: 6 mois sans reprise (automatique)

    Recu --> Resilie
    AcceptationTechnique --> Resilie: refus technique
    VisiteMedicale --> Resilie: refus médical
    AttenteEncaissement --> Resilie: non encaissement / annulation
    Resilie --> [*]
```

Les règles appliquées par l'appli au moment de valider une étape :

| Passage vers | Condition bloquante |
|---|---|
| Acceptation technique | un gestionnaire est affecté |
| Visite médicale | volet décès coché, décision technique renseignée et différente de "Refusé" |
| Attente encaissement | décision technique "Accepté" ou "Accepté avec surprime" ; si la VM est requise, il faut venir de l'étape Visite médicale avec une date de visite et un résultat favorable |
| Police éditée | prime encaissée, n° de police et date d'édition saisis |
| Transmis aux archives | date de transmission saisie |
| Archivé | n° de boîte d'archive saisi |
| Suspendu | motif choisi ; la date de suspension est posée automatiquement |
| Résilié | motif choisi : non encaissement, annulation, refus technique, refus médical, délai de 6 mois dépassé |

Un dossier suspendu ne peut que reprendre au statut qu'il avait avant, ou être résilié. Archivé et Résilié sont des états finaux : la fiche passe en lecture seule.

Chaque changement d'étape écrit une ligne dans HistoriqueBulletins (qui, quand, d'où vers où, commentaire). Le versioning SharePoint est activé en plus sur les trois listes.

---

## Installation

Comptez une demi-journée en tout. Il faut être propriétaire du site SharePoint et avoir le droit de créer des applications Power Apps (c'est le cas par défaut avec une licence Microsoft 365 E3, E5, Business Standard ou Business Premium).

### Étape 1 : créer les listes SharePoint

Sur un poste Windows avec PowerShell 7.4 ou plus :

```powershell
Install-Module PnP.PowerShell -Scope CurrentUser

# Une seule fois par tenant : crée l'application Entra ID utilisée par PnP.
# Un administrateur global doit donner son consentement.
Register-PnPEntraIDAppForInteractiveLogin -ApplicationName "PnP Suivi bulletins" -Tenant votretenant.onmicrosoft.com -Interactive
# Notez le ClientId affiché.

cd sharepoint-powerapps\suivi-bulletins\01-sharepoint
.\Creer-Listes.ps1 -SiteUrl https://votretenant.sharepoint.com/sites/Production -ClientId <ClientId> -AvecExemples
```

`-AvecExemples` ajoute 5 bulletins fictifs (BA-TEST-0001 à 0005) pour essayer l'appli. Supprimez-les avant la mise en service.

Si vous ne pouvez pas utiliser PowerShell, créez les listes à la main dans SharePoint en reprenant les noms internes du script (Statut, AffecteA, DateReception...). Créez chaque colonne d'abord avec son nom interne sans accent, puis renommez son libellé : Power Apps travaille avec le nom interne, et les formules en dépendent.

Les choix des colonnes Produit, Réseau commercial et motifs sont des exemples. Modifiez-les dans les paramètres de la liste pour coller à vos produits. Ne touchez pas aux valeurs de la colonne Statut sans modifier `App.Formulas.pfx` en même temps.

### Étape 2 : déclarer l'équipe

Dans la liste EquipeProduction, ajoutez une ligne par membre (les 8 personnes et plus) : nom affiché, compte Microsoft 365 dans Membre, rôle, Actif coché. Seuls les membres actifs apparaissent dans les listes d'affectation.

Ajoutez aussi ces personnes au groupe "Membres" du site : c'est ce qui leur donne le droit de modifier les listes.

### Étape 3 : construire l'application

1. Allez sur make.powerapps.com, vérifiez l'environnement en haut à droite, puis Créer > Application vide > Application canvas vide. Nom : "Suivi des bulletins", format Tablette.
2. Paramètres > Affichage : laissez 1366 x 768, gardez "Mettre à l'échelle" activé. Paramètres > Général : passez la "Limite de lignes de données" à 2000.
3. Données > Ajouter des données > SharePoint > votre site, cochez Bulletins, HistoriqueBulletins et EquipeProduction.
4. Dans l'arborescence, sélectionnez App, choisissez la propriété Formulas et collez tout le contenu de `App.Formulas.pfx`.
5. Toujours sur App, propriété OnStart :
   ```
   Set(varFiltreStatut, "Tous"); Set(varMesDossiers, false)
   ```
   Propriété StartScreen : `scrAccueil` (à faire après l'étape 6).
6. Collez les écrans, dans cet ordre : scrDetail, scrReception, scrListe, scrAccueil. Pour chacun, ouvrez le fichier `.pa.yaml`, copiez tout, puis dans Studio faites un clic droit dans l'arborescence des écrans > Coller (ou Ctrl+V après avoir cliqué dans l'arborescence). Des erreurs rouges peuvent apparaître tant que tous les écrans ne sont pas collés ; elles disparaissent ensuite.
7. Supprimez l'écran Screen1 créé par défaut.
8. Enregistrez, puis Publier.

Si Studio refuse un collage avec un message sur un type ou une version de contrôle (par exemple `Classic/DropDown@2.3.1`), votre Studio utilise une autre version de ce contrôle. Insérez ce contrôle à la main sur un écran vide, faites clic droit > Afficher le code, relevez la version affichée et remplacez-la dans le fichier avant de recoller.

### Étape 4 : partager

Dans make.powerapps.com, sur l'appli : Partager, puis ajoutez le groupe Microsoft 365 du site (ou les 8 personnes). Rôle "Utilisateur". Les droits sur les données viennent de SharePoint (étape 2), pas de ce partage.

### Étape 5 : intégrer dans la page SharePoint moderne

1. Dans le site, Nouveau > Page, modèle vide. Titre : "Suivi des bulletins".
2. Ajoutez une section pleine largeur, puis le composant WebPart "Power Apps".
3. Collez l'ID de l'application (make.powerapps.com > appli > Détails > ID de l'application) ou son lien web.
4. Publiez la page et ajoutez-la à la navigation du site.

### Étape 6 : les flux

Suivez `03-power-automate/Flux.md`. Créez au moins le flux 1, qui résilie les dossiers suspendus depuis 6 mois.

---

## Recette : scénario de test

Avec les données d'exemple :

1. Accueil : les compteurs affichent 1 Reçu, 1 Visite médicale, 1 Attente encaissement, 1 Suspendu. BA-TEST-0004 apparaît dans les suspensions qui expirent bientôt.
2. Réceptionner un nouveau bulletin avec volet décès, sans gestionnaire. Essayer de le passer en Acceptation technique : l'appli refuse. Affecter un gestionnaire, recommencer : ça passe.
3. Mettre la décision technique à "Accepté", tenter Attente encaissement : refus, la visite médicale est requise. Passer en Visite médicale, saisir date et résultat "Favorable", puis Attente encaissement.
4. Tenter Police éditée sans cocher "Prime encaissée" : refus. Cocher, saisir n° et date de police : ça passe.
5. Transmettre aux archives puis archiver avec un n° de boîte : la fiche passe en lecture seule.
6. Sur un autre dossier : Suspendre (motif obligatoire), vérifier le bandeau orange avec la date de résiliation, puis Reprendre.
7. Vérifier que l'historique liste chaque étape avec le nom de la personne.

## Points d'attention

Données médicales. La liste ne garde que le résultat de la visite (favorable ou non), jamais le contenu médical. Gardez-le ainsi : le rapport du médecin reste dans le circuit du médecin-conseil. Ne cassez pas l'héritage des permissions pour ouvrir la liste à d'autres services sans en parler à votre DPO.

Volumes. La liste, la recherche par n° ou par nom et les filtres sont délégués à SharePoint : ils marchent quel que soit le nombre de bulletins. Les compteurs de l'accueil, eux, comptent au plus 2000 lignes par case. Pour les dossiers en cours, c'est largement suffisant ; si vous recevez plus de 2000 bulletins par mois, le compteur "Bulletins reçus" du mois plafonnera à 2000.

Pièces scannées. Si vous voulez joindre le scan du bulletin, activez les pièces jointes de la liste Bulletins et ajoutez un contrôle Pièces jointes dans scrDetail, ou rangez les scans dans une bibliothèque de documents avec une colonne "N° de bulletin".

Délais. La durée de suspension (6 mois) et le seuil d'alerte (15 jours) sont dans `App.Formulas.pfx` (`DureeSuspensionMois`, `DelaiAlerteJours`). Si vous les changez, changez aussi le flux 1 et la colonne calculée "Fin de suspension".

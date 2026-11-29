# Suivi des BIA (SharePoint + Power Apps)

Application de l'équipe production pour suivre chaque bulletin d'adhésion individuel (BIA) papier. Elle couvre tout le parcours : réception du lot envoyé par le réseau commercial, contrôle d'exhaustivité, visite médicale, acceptation technique, classement, encaissement, édition de la police, puis numérisation et archivage. À tout moment, l'appli répond à deux questions : qui a fait quoi sur ce BIA, et où il se trouve.

Les données sont dans des listes SharePoint, l'écran est une application canvas Power Apps intégrée dans une page SharePoint moderne, et Power Automate envoie les e-mails et gère le délai de 6 mois. Aucune licence premium n'est nécessaire.

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `01-sharepoint/Creer-Listes.ps1` | crée les listes, colonnes, index, vues et la bibliothèque d'export |
| `01-sharepoint/Creation-manuelle.md` | la même chose à la main, sans PowerShell |
| `01-sharepoint/equipe-modele.csv` | modèle de la liste des acteurs (à copier en `equipe.csv`) |
| `01-sharepoint/produits-modele.csv` | modèle des codes produit (à copier en `produits.csv`) |
| `02-powerapps/App.Formulas.pfx` | réglages et règles : rôles, étapes, transitions, délais, domaine e-mail |
| `02-powerapps/App.OnStart.pfx` | démarrage de l'appli |
| `02-powerapps/scr*.pa.yaml` | les 7 écrans à coller dans Power Apps Studio |
| `03-power-automate/Flux.md` | les 4 flux, pas à pas |

`equipe.csv` et `produits.csv` sont exclus de Git : les noms et e-mails de l'équipe ne partent pas dans le dépôt.

## Le parcours d'un BIA

```mermaid
stateDiagram-v2
    [*] --> Recu: lot reçu (BIA + fichier de transmission)
    Recu --> ProductionValidee: contrôle d'exhaustivité du lot
    ProductionValidee --> VisiteMedicale: volet décès (BIA suspendu)
    ProductionValidee --> AcceptationTechnique: sans VM, attribué à un gestionnaire
    VisiteMedicale --> AcceptationTechnique: résultat favorable
    AcceptationTechnique --> AttenteEncaissement: classé APB / OPS / OVP
    AttenteEncaissement --> EditionPolice: prime encaissée
    EditionPolice --> TransmisArchives: police éditée, envoi par mail
    TransmisArchives --> Archive: numérisé + archivé physiquement
    Archive --> [*]

    VisiteMedicale --> Resilie: refus médical, ou 6 mois après arbitrage
    VisiteMedicale --> VisiteMedicale: arbitrage, prolongation
    ProductionValidee --> Suspendu
    AcceptationTechnique --> Suspendu
    AttenteEncaissement --> Suspendu
    Suspendu --> AttenteEncaissement: reprise au statut d'avant
    Suspendu --> Resilie: 6 mois sans reprise
    AttenteEncaissement --> Resilie: non encaissement / annulation
    Resilie --> [*]
```

### Qui fait quoi

| Étape | Qui peut la valider | Le BIA passe chez | Ce qui est exigé |
|---|---|---|---|
| Reçu | toute l'équipe (saisie) | responsable de production | code produit + suite du n° = n° de police unique |
| Production validée | responsable de production, au niveau du lot | responsable de production | nombre de BIA saisis = nombre annoncé dans le fichier de transmission |
| Visite médicale | responsable de production | service médical | volet décès ; le BIA est suspendu, le délai de 6 mois démarre |
| Acceptation technique | responsable (sans VM) ou service médical (après VM) | la personne attribuée | BIA attribué ; après VM, date et résultat favorable |
| Attente encaissement (classé) | gestionnaire attribué | la personne attribuée | décision technique favorable, mode de paiement, organisme payeur ; APB : placard et n° de boîte |
| Édition police | gestionnaire | édition de la police | prime encaissée avec date |
| Transmis aux archives | édition de la police | archives | date d'édition de la police |
| Archivé | archives | archives | numérisé, emplacement aux archives |
| Suspendu / Résilié | gestionnaire, service médical, responsable | inchangé | motif obligatoire |

Le responsable de production peut tout faire, et lui seul corrige un n° de police ou le volet décès. Archivé et Résilié sont des états finaux : la fiche passe en lecture seule, sauf pour le responsable.

### Classement après acceptation

- APB et OVP (banque organisme payeur) : le BIA attend dans une boîte d'archive numérotée, rangée dans un placard dédié. Banque, placard et n° de boîte sont obligatoires.
- OPS (entreprise payeuse) : classement par entreprise puis par produit. L'entreprise est obligatoire ; la fiche affiche "classement OPS ENTREPRISE / CODE".

### Le délai de 6 mois

- BIA en visite médicale : au bout de 6 mois, le chef d'équipe (rôle Visite médicale) arbitre. Dans la fiche, onglet "Visite médicale et acceptation", il prolonge jusqu'à une date choisie, avec une justification, ou il résilie (motif "Délai de suspension dépassé"). Tant qu'il n'a pas tranché, il reçoit un rappel par semaine et le BIA reste en rouge sur l'accueil.
- BIA suspendu pour une autre raison : résiliation automatique au bout de 6 mois, avec des rappels à 15, 7 et 1 jour.

### N° de police

Le n° de police est formé du préfixe produit, d'un point, puis de la suite de chiffres ou de lettres portée sur le BIA, par exemple `VSE2.104587`. À la saisie, on choisit le préfixe dans la liste et on tape seulement la suite : l'appli ajoute le point, met en majuscules et refuse les doublons.

Les préfixes se gèrent dans l'écran Paramétrage, réservé au responsable de production : préfixe, libellé, famille, volet décès, actif ou non. Le point final tapé par habitude est retiré automatiquement (`VSE2.` devient `VSE2`). Un préfixe déjà utilisé par des BIA ne se renomme pas : on le désactive et on en crée un nouveau. Depuis la saisie d'un BIA, le bouton "+ Nouveau préfixe" mène directement à cet écran.

### Les e-mails des acteurs

Les acteurs sont affichés par leur nom seul. Leur e-mail est composé à partir du premier prénom et du nom, sans accents ni espaces : `prenom.nom@domaine`, le format des adresses Outlook de la société. Le prénom ne sert qu'à composer l'e-mail. Le domaine et le format se règlent dans l'écran Paramétrage (`nom.prenom` et `nom` restent possibles). L'e-mail reste modifiable dans l'écran Équipe pour les homonymes. Il doit être identique à l'adresse de connexion Microsoft 365 de la personne : l'appli s'en sert pour reconnaître l'utilisateur et son rôle, et les flux pour envoyer les e-mails.

---

## Installation

Il faut être propriétaire du site SharePoint et pouvoir créer des applications Power Apps (inclus dans Microsoft 365 E3, E5, Business Standard ou Business Premium).

### Étape 1 : préparer l'équipe et les produits

Dans `01-sharepoint/` :

1. Copiez `equipe-modele.csv` en `equipe.csv`. Une ligne par personne : Nom, Prénoms, Rôle (Responsable production, Gestionnaire, Visite médicale, Édition police, Archives). Laissez Email vide pour qu'il soit composé (`prenom.nom@domaine`), ou mettez l'adresse Outlook exacte si elle sort de la règle.
2. Facultatif : copiez `produits-modele.csv` en `produits.csv` pour importer d'un coup une liste de préfixes existante. Sinon, ajoutez-les un par un dans l'écran Paramétrage.

Enregistrez les deux fichiers en CSV UTF-8, séparateur point-virgule. C'est le format par défaut d'Excel en français ("CSV UTF-8").

### Étape 2 : créer les listes

Sans PowerShell : suivez `01-sharepoint/Creation-manuelle.md` (création à la main dans le navigateur, puis passez directement à l'étape 3).

Sur un poste Windows avec PowerShell 7.4 ou plus :

```powershell
Install-Module PnP.PowerShell -Scope CurrentUser

# Une seule fois par tenant (un administrateur global donne son consentement) :
Register-PnPEntraIDAppForInteractiveLogin -ApplicationName "PnP Suivi BIA" -Tenant votretenant.onmicrosoft.com -Interactive
# Notez le ClientId affiché.

cd sharepoint-powerapps\suivi-bulletins\01-sharepoint
.\Creer-Listes.ps1 -SiteUrl https://votretenant.sharepoint.com/sites/Production -ClientId <ClientId> -DomaineMail votre-societe.ci -AvecExemples
```

`-AvecExemples` crée un lot de test (5 BIA annoncés, 4 saisis) et deux produits TESTE et TESTD. Supprimez-les avant la mise en service.

Le script crée EquipeProduction, Produits, LotsTransmission, Bulletins, HistoriqueBulletins, Parametres et la bibliothèque ExportsBIA. `-FormatEmail` vaut `prenom.nom` par défaut (`nom.prenom` ou `nom` possibles). Ajoutez ensuite les membres de l'équipe au groupe "Membres" du site : c'est ce qui leur donne le droit d'écrire dans les listes.

Si vous aviez lancé la première version du script sur le même site, supprimez d'abord les listes Bulletins, HistoriqueBulletins et EquipeProduction, ou utilisez un nouveau site.

### Étape 3 : construire l'application

1. make.powerapps.com > Créer > Application vide > Application canvas vide, format Tablette. Nom : "Suivi des BIA".
2. Paramètres > Affichage : 1366 x 768, "Mettre à l'échelle" activé. Paramètres > Général : "Limite de lignes de données" à 2000.
3. Données > Ajouter des données > SharePoint > votre site : cochez Bulletins, HistoriqueBulletins, LotsTransmission, EquipeProduction, Produits et Parametres.
4. Sélectionnez App dans l'arborescence :
   - propriété Formulas : collez `App.Formulas.pfx`, puis remplacez `SiteUrl` par l'adresse de votre site (le domaine e-mail se règle ensuite dans l'écran Paramétrage) ;
   - propriété OnStart : collez `App.OnStart.pfx`.
5. Créez le flux ExporterBIA (flux 3 de `Flux.md`) et ajoutez-le à l'appli (volet Power Automate > Ajouter un flux). Sinon le bouton d'export restera en erreur.
6. Collez les écrans dans cet ordre : scrDetail, scrReception, scrLots, scrRecherche, scrEquipe, scrParametres, scrAccueil. Pour chacun : ouvrez le fichier `.pa.yaml`, copiez tout, cliquez dans l'arborescence des écrans de Studio et faites Ctrl+V. Des erreurs rouges peuvent apparaître tant que tous les écrans ne sont pas collés.
7. App > StartScreen : `scrAccueil`. Supprimez Screen1.
8. Enregistrez, cliquez sur App > Exécuter OnStart, testez, puis Publier.

Si Studio refuse un collage à cause d'un type ou d'une version de contrôle (par exemple `Classic/DropDown@2.3.1`), votre Studio utilise une autre version. Insérez ce contrôle à la main, faites clic droit > Afficher le code, relevez la version et remplacez-la dans le fichier.

### Étape 4 : partager et intégrer dans SharePoint

1. Sur l'appli : Partager, avec le groupe Microsoft 365 du site ou les membres de l'équipe.
2. Dans le site : Nouveau > Page, section pleine largeur, composant WebPart "Power Apps", collez l'ID de l'appli (Détails > ID de l'application). Publiez la page et ajoutez-la à la navigation.

### Étape 5 : les flux

Suivez `03-power-automate/Flux.md`. Les flux 1 (délai de 6 mois) et 2 (e-mail au nouveau détenteur, dont la transmission aux archives) sont à faire tout de suite.

---

## Utilisation au quotidien

- Arrivée d'un envoi du réseau : écran "Lots reçus" > Nouveau lot (réf. du fichier de transmission, nombre de BIA annoncés). Joignez le fichier de transmission, puis "Saisir un BIA de ce lot" pour chaque bulletin ("Enregistrer et saisir le suivant" garde le lot).
- Contrôle d'exhaustivité : le compteur "BIA saisis X sur Y" passe au vert quand tout est là. Le responsable clique "Valider la production" : tous les BIA du lot passent en Production validée, avec une ligne d'historique chacun. S'il manque des BIA : "Signaler un écart" avec le détail.
- Aiguillage : sur chaque BIA, le responsable envoie en visite médicale (volet décès) ou attribue à un gestionnaire, puis valide l'acceptation technique.
- Rechercher une police : écran de recherche avec tous les critères (n° de police, code produit, nom, étape, mode de paiement, banque ou entreprise, lot, n° de boîte, détenteur, dates). Un clic ouvre la fiche, qui se modifie directement. "+ Ajouter un BIA" ouvre la saisie.
- "Les BIA chez moi" (accueil) : tout ce que vous détenez ou qui vous est attribué.

## Récupérer les données dans Excel

Trois possibilités, de la plus simple à la plus complète :

1. Depuis l'appli : faites une recherche, puis "Exporter vers Excel". Le fichier CSV (34 colonnes, accents et séparateur français) est rangé dans la bibliothèque ExportsBIA et s'ouvre aussitôt. Limite : 2000 lignes par export.
2. Depuis SharePoint : bouton "Liste SharePoint" de l'écran de recherche, choisissez une vue (APB en boîte, OPS par entreprise, Suspendus...), puis "Exporter > Exporter au format CSV" ou "Exporter vers Excel". Pas de limite de lignes.
3. Un classeur toujours à jour : dans Excel, Données > Obtenir des données > À partir des services en ligne > À partir d'une liste SharePoint Online. Collez l'adresse du site, choisissez Bulletins (et HistoriqueBulletins si besoin). "Actualiser tout" recharge les données. C'est la bonne base pour des tableaux croisés ou un reporting mensuel.

## Recette

Avec les données d'exemple :

1. Lots reçus : TRANSMISSION-TEST-001 affiche 4 sur 5, en orange, et "Valider la production" est grisé. Saisissez un 5e BIA dans le lot : le compteur passe au vert, validez.
2. Sur TESTD.000003 (volet décès) : l'étape proposée est Visite médicale, pas Acceptation technique. Envoyez-le en VM : le bandeau indique la date de résiliation automatique, le BIA passe chez le service médical.
3. Connecté avec un compte Gestionnaire : sur un BIA en Production validée, aucune action n'est proposée (c'est le travail du responsable).
4. Passer en Attente encaissement un BIA en APB ou OVP sans boîte : refus. Ajouter placard et boîte : accepté. La recherche par n° de boîte le retrouve.
5. Arbitrage : dans la liste Bulletins, mettez la date de suspension d'un BIA en visite médicale à plus de 6 mois en arrière. La fiche affiche "délai dépassé : arbitrage". Avec le compte du chef d'équipe, prolongez d'un mois : l'échéance change et l'historique garde la justification.
6. Édition police refusée tant que la prime n'est pas cochée encaissée.
7. Côté archives : refus tant que "Numérisé" n'est pas coché.
8. Paramétrage : ajoutez le préfixe `VSE2.` ; il est enregistré `VSE2` et proposé aussitôt à la saisie.
9. L'historique de chaque fiche montre chaque action, son auteur et le détenteur après l'action.

## Points d'attention

Données médicales. La liste garde seulement la date et le résultat de la visite, jamais le contenu médical. Ne cassez pas l'héritage des permissions pour ouvrir la liste à d'autres services sans l'accord de votre DPO.

Volumes. Les recherches sont déléguées à SharePoint : elles marchent quel que soit le nombre de BIA, mais renvoient au plus 2000 résultats (l'appli le signale). Les compteurs de l'accueil portent sur les BIA en cours, ce qui reste en dessous de cette limite.

Réglages. Préfixes produits et e-mails : écran Paramétrage. Délai de suspension, seuil d'alerte et adresse du site : en tête de `App.Formulas.pfx`. Si vous changez les 6 mois, changez aussi le flux 1 et la colonne calculée "Fin de suspension".

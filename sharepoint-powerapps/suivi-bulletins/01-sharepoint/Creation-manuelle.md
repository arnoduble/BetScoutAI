# Créer les listes à la main dans SharePoint (sans PowerShell)

À suivre si le script `Creer-Listes.ps1` ne peut pas être lancé. Le résultat est le même. Comptez 1 h 30 à 2 h.

Tout se fait dans le navigateur, sur le site BIAFLUX, avec un compte propriétaire du site.

---

## La règle à respecter : nom interne d'abord, libellé ensuite

SharePoint donne à chaque colonne un nom interne, fixé une fois pour toutes au moment de sa création. L'appli Power Apps et les flux travaillent avec ce nom interne.

Pour chaque colonne :

1. Créez-la en tapant exactement le nom interne du tableau (colonne "Nom à la création"), sans accent ni espace. Par exemple `DateReception`.
2. Une fois créée, renommez-la avec le libellé lisible (colonne "Libellé final"), par exemple "Date de réception". Le nom interne ne change pas.

Si vous créez directement "Date de réception", le nom interne devient `Date_x0020_de_x0020_r_x00e9_ception` et l'appli ne trouve plus la colonne. Dans ce cas, supprimez la colonne et recréez-la.

L'étape 2 est facultative : une colonne qui garde le nom `DateReception` fonctionne très bien. Le libellé sert seulement au confort de lecture dans SharePoint.

---

## Les gestes de base

Créer une liste :
Page d'accueil du site > Nouveau > Liste > Liste vide. Tapez le nom de la liste exactement comme indiqué (`Bulletins`, `EquipeProduction`...), décochez "Afficher dans la navigation du site" si vous voulez, puis Créer.

Ajouter une colonne :
Dans la liste, cliquez sur "+ Ajouter une colonne" (à droite des en-têtes) > choisissez le type > dans "Nom", tapez le nom interne > réglez les options > Enregistrer.

Les options utiles se trouvent sous "Plus d'options" :
- "Exiger que cette colonne contienne des informations" = obligatoire ;
- "Appliquer des valeurs uniques" = pas de doublon ;
- "Valeur par défaut".

Selon le type de colonne :
- Date et heure : "Inclure l'heure" sur Non, sauf si le tableau indique "date + heure".
- Nombre : "Nombre de décimales" sur 0.
- Plusieurs lignes de texte : désactivez "Utiliser le texte enrichi amélioré".
- Choix : tapez une valeur par ligne, exactement comme dans le tableau, accents compris. Réglez la "Valeur par défaut" comme indiqué ; si le tableau ne donne pas de défaut, mettez "Aucune". Ce point compte : un défaut oublié sur "Décision technique" mettrait "Accepté" sur tous les BIA.

Renommer une colonne (libellé final) :
Cliquez sur l'en-tête de la colonne > Paramètres de colonne > Modifier > changez le Nom > Enregistrer. Faites de même pour la colonne "Titre" qui existe déjà dans chaque liste.

Indexer une colonne :
Roue dentée en haut à droite > Paramètres de la liste > Colonnes indexées > Créer un nouvel index > choisissez la colonne > Créer. Un index par colonne.

---

## 1. Liste `EquipeProduction`

| Nom à la création | Type | Options | Libellé final |
|---|---|---|---|
| Titre (existe déjà) | Une ligne de texte | | Nom affiché |
| `Nom` | Une ligne de texte | obligatoire | Nom |
| `Prenoms` | Une ligne de texte | | Prénoms |
| `Email` | Une ligne de texte | obligatoire | E-mail |
| `Role` | Choix | obligatoire ; choix : `Responsable production`, `Gestionnaire`, `Visite médicale`, `Édition police`, `Archives` ; défaut `Gestionnaire` | Rôle |
| `Actif` | Oui/Non | défaut Oui | Actif |

Index : `Email`.

Ajoutez ensuite une ligne par membre de l'équipe. Remplissez au minimum la vôtre, avec le rôle "Responsable production" si c'est votre rôle, ou celle du responsable : l'écran Équipe de l'appli permet ensuite d'ajouter les autres.
- Nom affiché : le nom en majuscules (ex. `BLE`)
- Nom : idem
- Prénoms : le prénom
- E-mail : l'adresse Outlook exacte, en minuscules (ex. `prenom.nom@votre-domaine`)
- Rôle, Actif : Oui

## 2. Liste `Produits`

| Nom à la création | Type | Options | Libellé final |
|---|---|---|---|
| Titre (existe déjà) | Une ligne de texte | appliquer des valeurs uniques (SharePoint demande d'indexer : acceptez) | Code produit |
| `Libelle` | Une ligne de texte | | Libellé |
| `Famille` | Choix | obligatoire ; choix : `Épargne`, `Prévoyance décès`, `Mixte épargne + décès`, `Autre` ; défaut Aucune | Famille |
| `VoletDeces` | Oui/Non | défaut Non | Volet décès |
| `Actif` | Oui/Non | défaut Oui | Actif |

Inutile de saisir les préfixes ici : l'écran Paramétrage de l'appli le fait, et retire le point final.

## 3. Liste `LotsTransmission`

| Nom à la création | Type | Options | Libellé final |
|---|---|---|---|
| Titre (existe déjà) | Une ligne de texte | | Réf. fichier de transmission |
| `DateReception` | Date et heure | sans heure, obligatoire | Date de réception |
| `Reseau` | Une ligne de texte | | Réseau / apporteur |
| `NbAnnonces` | Nombre | 0 décimale | BIA annoncés dans le fichier |
| `StatutLot` | Choix | choix : `En contrôle`, `Production validée`, `Écart signalé` ; défaut `En contrôle` | Statut du lot |
| `RecuParEmail` | Une ligne de texte | | Reçu par |
| `ValideParEmail` | Une ligne de texte | | Validé par |
| `DateValidation` | Date et heure | date + heure | Date de validation |
| `Commentaire` | Plusieurs lignes de texte | texte brut | Commentaire / écart constaté |

Index : `Titre`, `StatutLot`, `DateReception`.
Les pièces jointes (pour le fichier de transmission) sont activées par défaut. Vérifiez-le dans Paramètres de la liste > Paramètres avancés > Pièces jointes : Activées.

## 4. Liste `Bulletins`

C'est la plus longue : 43 colonnes à ajouter. Elles sont regroupées ici par thème, mais l'ordre de création n'a pas d'importance.

| Nom à la création | Type | Options | Libellé final |
|---|---|---|---|
| Titre (existe déjà) | Une ligne de texte | appliquer des valeurs uniques | N° de police |
| **Identification** | | | |
| `CodeProduit` | Une ligne de texte | obligatoire | Code produit |
| `NumeroBIA` | Une ligne de texte | obligatoire | Suffixe du n° de police |
| `Famille` | Une ligne de texte | (texte, pas choix) | Famille de produit |
| `LotId` | Nombre | 0 décimale | ID du lot |
| `RefLot` | Une ligne de texte | | Réf. fichier de transmission |
| `DateReception` | Date et heure | sans heure, obligatoire | Date de réception |
| `Reseau` | Une ligne de texte | | Réseau / apporteur |
| `SaisiParEmail` | Une ligne de texte | | Saisi par |
| **Souscripteur** | | | |
| `NomSouscripteur` | Une ligne de texte | obligatoire | Nom du souscripteur |
| `PrenomsSouscripteur` | Une ligne de texte | | Prénoms |
| `DateNaissance` | Date et heure | sans heure | Date de naissance |
| `Telephone` | Une ligne de texte | | Téléphone |
| `CapitalAssure` | Nombre | 0 décimale | Capital assuré |
| `Prime` | Nombre | 0 décimale | Prime |
| `VoletDeces` | Oui/Non | défaut Non | Volet décès |
| **Suivi** | | | |
| `Statut` | Choix | obligatoire ; choix (dans cet ordre) : `Reçu`, `Production validée`, `Visite médicale`, `Acceptation technique`, `Attente encaissement`, `Édition police`, `Transmis aux archives`, `Archivé`, `Suspendu`, `Résilié` ; défaut `Reçu` | Statut |
| `StatutAvantInterruption` | Une ligne de texte | | Statut avant suspension ou résiliation |
| `DateChangementStatut` | Date et heure | date + heure | Dernier changement de statut |
| `AffecteAEmail` | Une ligne de texte | | Attribué à |
| `DetenteurEmail` | Une ligne de texte | | Détenteur actuel du BIA |
| **Visite médicale et acceptation** | | | |
| `DateConvocationVM` | Date et heure | sans heure | Convocation VM |
| `DateVisiteMedicale` | Date et heure | sans heure | Visite médicale passée le |
| `ResultatVM` | Choix | choix : `Favorable`, `Favorable avec surprime`, `Ajourné`, `Défavorable` ; défaut Aucune | Résultat VM |
| `DecisionTechnique` | Choix | choix : `Accepté`, `Accepté avec surprime`, `Ajourné`, `Refusé` ; défaut Aucune | Décision technique |
| `DateDecisionTechnique` | Date et heure | sans heure | Date de décision technique |
| **Classement et encaissement** | | | |
| `ModePaiement` | Choix | choix : `APB`, `OPS`, `OVP` ; défaut Aucune | Mode de paiement |
| `OrganismePayeur` | Une ligne de texte | | Organisme payeur (banque ou entreprise) |
| `Placard` | Une ligne de texte | | Placard |
| `NumeroBoite` | Une ligne de texte | | N° de boîte de classement |
| `Encaisse` | Oui/Non | défaut Non | Prime encaissée |
| `DateEncaissement` | Date et heure | sans heure | Date d'encaissement |
| `ReferenceEncaissement` | Une ligne de texte | | Référence d'encaissement |
| **Police et archives** | | | |
| `DateEditionPolice` | Date et heure | sans heure | Date d'édition de la police |
| `DateTransmissionArchives` | Date et heure | sans heure | Transmis aux archives le |
| `Numerise` | Oui/Non | défaut Non | Numérisé |
| `DateArchivage` | Date et heure | sans heure | Date d'archivage physique |
| `EmplacementArchive` | Une ligne de texte | | Emplacement aux archives |
| **Suspension et résiliation** | | | |
| `DateSuspension` | Date et heure | sans heure | Date de suspension |
| `ProlongationVMJusquAu` | Date et heure | sans heure | Visite médicale prolongée jusqu'au (arbitrage) |
| `MotifSuspension` | Choix | choix : `Visite médicale`, `Pièces manquantes`, `Attente encaissement`, `Attente avis médecin-conseil`, `Autre` ; défaut Aucune | Motif de suspension |
| `DateResiliation` | Date et heure | sans heure | Date de résiliation |
| `MotifResiliation` | Choix | choix : `Non encaissement`, `Annulation`, `Refus technique`, `Refus médical`, `Délai de suspension dépassé (6 mois)` ; défaut Aucune | Motif de résiliation |
| `Commentaires` | Plusieurs lignes de texte | texte brut | Commentaires |

Index (11) : `Statut`, `CodeProduit`, `NomSouscripteur`, `LotId`, `DateReception`, `AffecteAEmail`, `DetenteurEmail`, `ModePaiement`, `OrganismePayeur`, `NumeroBoite`, `DateSuspension`. Le Titre est déjà indexé par la règle "valeurs uniques".

Colonne facultative, seulement pour les vues SharePoint (l'appli et les flux font le calcul eux-mêmes) : `DateFinSuspension`, type "Calculée", formule ci-dessous, type de données "Date et heure", format "Date uniquement". Libellé final : "Fin de suspension (6 mois)".
```
=SI(ESTVIDE([DateSuspension]);"";DATE(ANNEE([DateSuspension]);MOIS([DateSuspension])+6;JOUR([DateSuspension])))
```
Si SharePoint refuse cette formule, essayez la version anglaise avec des virgules : `=IF(ISBLANK([DateSuspension]),"",DATE(YEAR([DateSuspension]),MONTH([DateSuspension])+6,DAY([DateSuspension])))`. Si aucune ne passe, passez-vous de cette colonne. La formule désigne la colonne par son libellé affiché : si vous avez déjà renommé DateSuspension en "Date de suspension", écrivez `[Date de suspension]` à la place de `[DateSuspension]`.

## 5. Liste `HistoriqueBulletins`

| Nom à la création | Type | Options | Libellé final |
|---|---|---|---|
| Titre (existe déjà) | Une ligne de texte | | N° de police |
| `BulletinId` | Nombre | 0 décimale | ID du BIA |
| `Action` | Une ligne de texte | | Action |
| `AncienStatut` | Une ligne de texte | | Ancien statut |
| `NouveauStatut` | Une ligne de texte | | Nouveau statut |
| `DateAction` | Date et heure | date + heure | Date de l'action |
| `ActeurEmail` | Une ligne de texte | | Fait par (e-mail) |
| `ActeurNom` | Une ligne de texte | | Fait par |
| `DetenteurEmail` | Une ligne de texte | | Détenteur après action |
| `Commentaire` | Plusieurs lignes de texte | texte brut | Commentaire |

Index : `BulletinId`, `ActeurEmail`.

## 6. Liste `Parametres`

| Nom à la création | Type | Options | Libellé final |
|---|---|---|---|
| Titre (existe déjà) | Une ligne de texte | | Clé |
| `Valeur` | Une ligne de texte | | Valeur |

Index : `Titre`.

Ajoutez deux lignes :

| Clé | Valeur |
|---|---|
| `DomaineMail` | le domaine de vos adresses Outlook (ce qui suit le @) |
| `FormatEmail` | `prenom.nom` |

## 7. Bibliothèque `ExportsBIA`

Nouveau > Bibliothèque de documents > nom `ExportsBIA` > Créer. Aucune colonne à ajouter : elle reçoit les exports Excel de l'appli.

---

## Vérification finale

Pour chaque liste : roue dentée > Paramètres de la liste. La section "Colonnes" affiche les libellés. Cliquez sur une colonne : la fin de l'adresse dans le navigateur montre son nom interne (`...&Field=DateReception`). Contrôlez au moins `Statut`, `DateReception`, `DetenteurEmail` et `ProlongationVMJusquAu` dans Bulletins.

Ensuite, reprenez le README à l'étape 3 (construire l'application). Au moment d'ajouter les données dans Power Apps, choisissez le site BIAFLUX et cochez les 6 listes.

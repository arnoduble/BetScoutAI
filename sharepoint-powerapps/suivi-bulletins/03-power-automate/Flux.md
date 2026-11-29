# Flux Power Automate

Quatre flux complètent l'appli. Tous utilisent des connecteurs standards (SharePoint, Office 365 Outlook, Power Apps), inclus dans les licences Microsoft 365.

| Flux | Indispensable ? | Rôle |
|---|---|---|
| 1. Contrôle quotidien des suspensions | oui | résilie les BIA suspendus depuis 6 mois ; pour la visite médicale, demande l'arbitrage du chef d'équipe |
| 2. Prévenir le nouveau détenteur | oui | e-mail à la personne qui reçoit le BIA (dont la transmission aux archives) |
| 3. ExporterBIA | si vous gardez le bouton "Exporter vers Excel" | crée le fichier CSV et renvoie son lien |
| 4. Point hebdomadaire | non | tableau des BIA en cours au responsable de production |

Les noms d'actions dans les expressions sont ceux de l'interface en français. Si Power Automate a nommé votre action autrement (`Appliquer_à_chacun_2`...), corrigez le nom dans l'expression.

---

## Flux 1 : contrôle quotidien des suspensions

Le délai de 6 mois court pendant les statuts "Visite médicale" et "Suspendu", à partir de la date de suspension posée par l'appli. Les deux cas sont traités différemment :

- "Suspendu" (pièces manquantes, attente d'encaissement...) : résiliation automatique à 6 mois ;
- "Visite médicale" : pas de résiliation automatique. Le chef d'équipe (rôle Visite médicale) reçoit une demande d'arbitrage. Dans l'appli, il résilie ou prolonge jusqu'à une date qu'il choisit. Une prolongation repousse l'échéance à cette date.

Type : flux cloud planifié, tous les jours à 06:00 (fuseau horaire du bureau).

1. "Obtenir les éléments", renommée `Suspendus` : liste Bulletins, requête de filtre
   ```
   Statut eq 'Suspendu' or Statut eq 'Visite médicale'
   ```
   Paramètres > Pagination activée, seuil 5000.

2. "Appliquer à chacun" sur `value`. Dedans :

   - Composer `FinSuspension` (6 mois, ou la prolongation si elle est plus tardive) :
     ```
     if(
       and(
         equals(items('Appliquer_à_chacun')?['Statut']?['Value'], 'Visite médicale'),
         not(empty(items('Appliquer_à_chacun')?['ProlongationVMJusquAu'])),
         greater(ticks(items('Appliquer_à_chacun')?['ProlongationVMJusquAu']), ticks(addToTime(items('Appliquer_à_chacun')?['DateSuspension'], 6, 'Month')))
       ),
       items('Appliquer_à_chacun')?['ProlongationVMJusquAu'],
       addToTime(items('Appliquer_à_chacun')?['DateSuspension'], 6, 'Month')
     )
     ```
   - Composer `JoursRestants` :
     ```
     div(sub(ticks(startOfDay(outputs('FinSuspension'))), ticks(startOfDay(utcNow()))), 864000000000)
     ```
   - Condition : `outputs('JoursRestants')` inférieur ou égal à `0`

   Branche Oui (délai dépassé) : ajoutez d'abord une condition `items('Appliquer_à_chacun')?['Statut']?['Value']` est égal à `Visite médicale`.

   Si c'est une visite médicale (arbitrage) :
   - Condition : `mod(mul(outputs('JoursRestants'), -1), 7)` est égal à `0` (le jour de l'échéance, puis chaque semaine tant que rien n'est décidé).
   - Si oui, "Envoyer un e-mail (V2)" au chef d'équipe (rôle Visite médicale) :
     - Objet : `Arbitrage requis : BIA @{items('Appliquer_à_chacun')?['Title']} en visite médicale depuis plus de 6 mois`
     - Corps : souscripteur, date de suspension, convocation et résultat VM s'ils existent, et la consigne : ouvrir la fiche, onglet "Visite médicale et acceptation", puis prolonger ou résilier.

   Sinon (statut Suspendu), résiliation automatique :
   - "Mettre à jour l'élément" (Bulletins), Id `items('Appliquer_à_chacun')?['ID']` :
     - Titre : `items('Appliquer_à_chacun')?['Title']`
     - Statut Value : `Résilié`
     - Statut avant suspension ou résiliation : `items('Appliquer_à_chacun')?['Statut']?['Value']`
     - Motif de résiliation Value : `Délai de suspension dépassé (6 mois)`
     - Date de résiliation et Dernier changement de statut : `utcNow()`
   - "Créer un élément" (HistoriqueBulletins) :
     - Titre : `items('Appliquer_à_chacun')?['Title']` ; ID du BIA : `items('Appliquer_à_chacun')?['ID']`
     - Action : `Résiliation automatique (6 mois sans conversion en police)`
     - Ancien statut : `items('Appliquer_à_chacun')?['Statut']?['Value']` ; Nouveau statut : `Résilié`
     - Date de l'action : `utcNow()` ; Fait par : `Automatique (Power Automate)`
     - Détenteur après action : `items('Appliquer_à_chacun')?['DetenteurEmail']`
   - "Envoyer un e-mail (V2)" à `items('Appliquer_à_chacun')?['DetenteurEmail']` et au responsable de production.

   Branche Non : condition "ou" sur `outputs('JoursRestants')` égal à `15`, `7` ou `1`. Si oui, e-mail au détenteur :
   - Objet : `BIA @{items('Appliquer_à_chacun')?['Title']} : résiliation dans @{outputs('JoursRestants')} jour(s)`
   - Corps : statut (visite médicale ou suspension), date de fin `formatDateTime(outputs('FinSuspension'), 'dd/MM/yyyy')`.

Sur l'accueil de l'appli, les BIA échus s'affichent en rouge : "Arbitrage du chef d'équipe" pour une visite médicale, "Échue, à résilier" pour une autre suspension. Pour qu'un humain valide aussi ces dernières, remplacez la résiliation automatique par un e-mail au responsable.

---

## Flux 2 : prévenir le nouveau détenteur

Chaque changement d'étape fait passer le BIA chez quelqu'un : le service médical, le gestionnaire, l'édition de la police, les archives. Ce flux envoie un e-mail à la personne qui le reçoit. La transmission par mail aux archives part donc toute seule quand l'édition passe le BIA à l'étape "Transmis aux archives".

Type : flux cloud automatisé.

1. Déclencheur "Lorsqu'un élément est créé ou modifié", liste Bulletins.
2. "Obtenir les modifications d'un élément ou d'un fichier (propriétés uniquement)", renommée `Modifs` :
   - Id : `triggerOutputs()?['body/ID']`
   - Depuis : `triggerOutputs()?['body/{TriggerWindowStartToken}']`
3. Condition ("et") :
   - `body('Modifs')?['ColumnHasChanged']?['DetenteurEmail']` est égal à `true`
   - `empty(triggerOutputs()?['body/DetenteurEmail'])` est égal à `false`
4. Si oui, "Envoyer un e-mail (V2)" :
   - À : `triggerOutputs()?['body/DetenteurEmail']`
   - Objet : `BIA @{triggerOutputs()?['body/Title']} : @{triggerOutputs()?['body/Statut/Value']}`
   - Corps : souscripteur, famille, étape, mode de paiement, placard et boîte, lien vers l'appli.

Pour un message particulier aux archives, ajoutez avant l'envoi un "Switch" sur `triggerOutputs()?['body/Statut/Value']` avec un cas `Transmis aux archives` ("Police éditée, BIA à numériser et archiver").

---

## Flux 3 : ExporterBIA (bouton "Exporter vers Excel")

L'appli prépare le contenu du fichier (séparateur point-virgule, accents compris : il s'ouvre directement dans Excel en français). Le flux l'enregistre dans la bibliothèque ExportsBIA et renvoie le lien.

1. Créer > Flux cloud instantané > déclencheur "Power Apps (V2)". Nom du flux : `ExporterBIA` (exactement, l'appli l'appelle par ce nom).
2. Dans le déclencheur, ajoutez deux entrées de type Texte : `nomFichier` puis `contenu` (dans cet ordre).
3. SharePoint "Créer un fichier" :
   - Site : votre site ; Chemin du dossier : `/ExportsBIA`
   - Nom du fichier : `triggerBody()['text']` (entrée nomFichier)
   - Contenu du fichier : `triggerBody()['text_1']` (entrée contenu)
4. SharePoint "Obtenir les propriétés du fichier" : bibliothèque ExportsBIA, Id = `body('Créer_un_fichier')?['ItemId']`.
5. "Répondre à une application ou un flux PowerApp" : une sortie Texte nommée `lien`, valeur = `{Link}` de l'action précédente.
6. Enregistrez. Dans Power Apps Studio : volet Power Automate > Ajouter un flux > ExporterBIA.

Si vous ne voulez pas de ce flux, supprimez le bouton `btnRchExporter` de l'écran de recherche. Les deux autres façons de passer dans Excel restent disponibles (voir README).

---

## Flux 4 : point hebdomadaire

Type : flux planifié, chaque lundi à 07:30.

1. "Obtenir les éléments" Bulletins, filtre `Statut ne 'Archivé' and Statut ne 'Résilié'`, classer par `DateReception`, pagination activée.
2. "Sélectionner" à partir de `value` :

   | Clé | Valeur |
   |---|---|
   | N° police | `item()?['Title']` |
   | Souscripteur | `item()?['NomSouscripteur']` |
   | Étape | `item()?['Statut']?['Value']` |
   | Détenteur | `item()?['DetenteurEmail']` |
   | Classement | `concat(item()?['ModePaiement']?['Value'], ' ', item()?['Placard'], ' ', item()?['NumeroBoite'])` |
   | Jours depuis réception | `div(sub(ticks(utcNow()), ticks(item()?['DateReception'])), 864000000000)` |
3. "Créer une table HTML" puis "Envoyer un e-mail (V2)" au responsable de production.

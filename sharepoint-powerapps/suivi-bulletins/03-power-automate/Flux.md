# Flux Power Automate

Trois flux complètent l'appli. Le premier est le seul indispensable : sans lui, personne ne surveille la limite des 6 mois de suspension.

Tous se créent dans make.powerautomate.com > Créer. Les connecteurs utilisés (SharePoint, Office 365 Outlook) sont standards et inclus dans les licences Microsoft 365.

Dans les expressions ci-dessous, le nom des actions est celui de l'interface en français. Si Power Automate a nommé votre action autrement (`Appliquer_à_chacun_2`, etc.), adaptez le nom dans l'expression.

---

## Flux 1 : contrôle quotidien des suspensions

But : chaque matin, résilier les bulletins suspendus depuis 6 mois et prévenir le gestionnaire 15, 7 et 1 jour avant l'échéance.

Type : flux cloud planifié, tous les jours à 06:00, fuseau horaire de votre bureau.

### Étapes

1. Déclencheur Recurrence : intervalle 1, fréquence Jour, heure 6, fuseau horaire.

2. Action SharePoint "Obtenir les éléments", renommée `Suspendus`
   - Site : votre site
   - Liste : Bulletins
   - Requête de filtre : `Statut eq 'Suspendu'`
   - Paramètres de l'action > Pagination activée, seuil 5000

3. Action "Appliquer à chacun" sur `value` de `Suspendus`. Dedans :

   a. Composer, renommé `FinSuspension` :
   ```
   addToTime(items('Appliquer_à_chacun')?['DateSuspension'], 6, 'Month')
   ```

   b. Composer, renommé `JoursRestants` :
   ```
   div(sub(ticks(startOfDay(outputs('FinSuspension'))), ticks(startOfDay(utcNow()))), 864000000000)
   ```

   c. Condition : `outputs('JoursRestants')` est inférieur ou égal à `0`

   Branche Oui (délai dépassé) :

   - SharePoint "Mettre à jour l'élément"
     - Liste : Bulletins, Id : `items('Appliquer_à_chacun')?['ID']`
     - Titre : `items('Appliquer_à_chacun')?['Title']`
     - Statut Value : `Résilié`
     - Motif de résiliation Value : `Délai de suspension dépassé (6 mois)`
     - Date de résiliation : `utcNow()`
     - Dernier changement de statut : `utcNow()`
     - Statut avant suspension ou résiliation : `items('Appliquer_à_chacun')?['StatutAvantInterruption']` (on garde la valeur)
   - SharePoint "Créer un élément" dans HistoriqueBulletins
     - Titre : `items('Appliquer_à_chacun')?['Title']`
     - ID du bulletin : `items('Appliquer_à_chacun')?['ID']`
     - Ancien statut : `Suspendu`
     - Nouveau statut : `Résilié`
     - Date de l'action : `utcNow()`
     - Commentaire : `Résiliation automatique : bulletin non converti en police 6 mois après sa suspension.`
   - Office 365 Outlook "Envoyer un e-mail (V2)"
     - À : `items('Appliquer_à_chacun')?['AffecteA']?['Email']` ; ajoutez l'adresse du chef d'équipe
     - Objet : `Bulletin @{items('Appliquer_à_chacun')?['Title']} résilié (6 mois de suspension)`
     - Corps : n° de bulletin, souscripteur, date de suspension, motif.

   Branche Non : nouvelle condition, "ou" entre trois lignes :
   - `outputs('JoursRestants')` est égal à `15`
   - `outputs('JoursRestants')` est égal à `7`
   - `outputs('JoursRestants')` est égal à `1`

   Si oui : "Envoyer un e-mail (V2)" au gestionnaire
   - Objet : `Bulletin @{items('Appliquer_à_chacun')?['Title']} : résiliation dans @{outputs('JoursRestants')} jour(s)`
   - Corps : rappel du motif de suspension et de la date de fin `formatDateTime(outputs('FinSuspension'), 'dd/MM/yyyy')`.

Les dossiers sans gestionnaire n'ont pas d'adresse e-mail : ajoutez une condition `empty(items('Appliquer_à_chacun')?['AffecteA']?['Email'])` pour envoyer dans ce cas au chef d'équipe.

Si vous préférez qu'un humain valide chaque résiliation, remplacez la branche Oui par un simple e-mail au chef d'équipe. Le dossier apparaît alors en rouge "Échue, à résilier" sur l'accueil de l'appli, et il le résilie à la main.

---

## Flux 2 : prévenir le gestionnaire quand on lui affecte un dossier

Type : flux cloud automatisé.

1. Déclencheur SharePoint "Lorsqu'un élément est créé ou modifié", liste Bulletins.

2. Action SharePoint "Obtenir les modifications d'un élément ou d'un fichier (propriétés uniquement)", renommée `Modifs`
   - Id : `triggerOutputs()?['body/ID']`
   - Depuis : `triggerOutputs()?['body/{TriggerWindowStartToken}']`

3. Condition (les deux lignes en "et") :
   - `body('Modifs')?['ColumnHasChanged']?['AffecteA']` est égal à `true`
   - `empty(triggerOutputs()?['body/AffecteA/Email'])` est égal à `false`

4. Si oui : "Envoyer un e-mail (V2)"
   - À : `triggerOutputs()?['body/AffecteA/Email']`
   - Objet : `Nouveau dossier : bulletin @{triggerOutputs()?['body/Title']}`
   - Corps : souscripteur, produit, volet décès oui/non, lien vers l'appli (copiez le lien "Lire" depuis les détails de l'appli).

À la création d'un bulletin déjà affecté, ColumnHasChanged vaut aussi true : le gestionnaire reçoit bien l'e-mail.

---

## Flux 3 : point hebdomadaire pour le chef d'équipe

Type : flux cloud planifié, chaque lundi à 07:30.

1. Recurrence : fréquence Semaine, jour Lundi, heure 7, minute 30.
2. "Obtenir les éléments" Bulletins, filtre :
   ```
   Statut ne 'Archivé' and Statut ne 'Résilié'
   ```
   Classer par : `DateReception`. Pagination activée.
3. Opération de données "Sélectionner", à partir de `value` :
   | Clé | Valeur |
   |---|---|
   | Bulletin | `item()?['Title']` |
   | Souscripteur | `item()?['NomSouscripteur']` |
   | Étape | `item()?['Statut']?['Value']` |
   | Gestionnaire | `item()?['AffecteA']?['DisplayName']` |
   | Reçu le | `formatDateTime(item()?['DateReception'], 'dd/MM/yyyy')` |
   | Jours | `div(sub(ticks(utcNow()), ticks(item()?['DateReception'])), 864000000000)` |
4. "Créer une table HTML" à partir de la sortie de Sélectionner.
5. "Envoyer un e-mail (V2)" au chef d'équipe, avec la table dans le corps.

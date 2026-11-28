<#
.SYNOPSIS
    Crée les listes SharePoint de l'application "Suivi des bulletins d'adhésion".

.DESCRIPTION
    Trois listes sont créées (ou complétées si elles existent déjà) :
      - Bulletins            : un élément par bulletin reçu du réseau commercial
      - HistoriqueBulletins  : une ligne par changement de statut (traçabilité)
      - EquipeProduction     : les membres de l'équipe et leur rôle

    Le script peut être relancé sans risque : il ne recrée pas une colonne qui existe déjà.

.PARAMETER SiteUrl
    Adresse du site SharePoint, ex. https://contoso.sharepoint.com/sites/Production

.PARAMETER ClientId
    Identifiant de l'application Entra ID utilisée par PnP PowerShell
    (voir README, étape 1 : Register-PnPEntraIDAppForInteractiveLogin).

.PARAMETER AvecExemples
    Ajoute 5 bulletins fictifs pour tester l'application.

.EXAMPLE
    .\Creer-Listes.ps1 -SiteUrl https://contoso.sharepoint.com/sites/Production -ClientId 00000000-0000-0000-0000-000000000000 -AvecExemples
#>
param(
    [Parameter(Mandatory = $true)] [string] $SiteUrl,
    [Parameter(Mandatory = $true)] [string] $ClientId,
    [switch] $AvecExemples
)

$ErrorActionPreference = 'Stop'
Import-Module PnP.PowerShell

Connect-PnPOnline -Url $SiteUrl -Interactive -ClientId $ClientId

# ---------------------------------------------------------------------------
# Fonctions utilitaires
# ---------------------------------------------------------------------------

function Get-OuCreerListe {
    param([string] $Titre, [string] $Url)
    $liste = Get-PnPList -Identity "Lists/$Url" -ErrorAction SilentlyContinue
    if (-not $liste) {
        Write-Host "Création de la liste $Titre" -ForegroundColor Cyan
        $liste = New-PnPList -Title $Titre -Url "Lists/$Url" -Template GenericList -EnableVersioning -OnQuickLaunch
    }
    else {
        Write-Host "La liste $Titre existe déjà, on la complète" -ForegroundColor Yellow
    }
    return $liste
}

function Add-Champ {
    param([string] $Liste, [string] $Xml)
    $nom = ([xml]$Xml).Field.Name
    $existe = Get-PnPField -List $Liste -Identity $nom -ErrorAction SilentlyContinue
    if ($existe) {
        Write-Host "  = $nom (déjà présent)"
        return
    }
    Add-PnPFieldFromXml -List $Liste -FieldXml $Xml | Out-Null
    Write-Host "  + $nom"
}

function Esc { param([string] $t) [System.Security.SecurityElement]::Escape($t) }

function Xml-Choix {
    param([string] $Nom, [string] $Libelle, [string[]] $Choix, [string] $Defaut = '', [switch] $Obligatoire)
    $req = if ($Obligatoire) { 'TRUE' } else { 'FALSE' }
    $def = if ($Defaut) { "<Default>$(Esc $Defaut)</Default>" } else { '' }
    $items = ($Choix | ForEach-Object { "<CHOICE>$(Esc $_)</CHOICE>" }) -join ''
    return "<Field Type='Choice' Format='Dropdown' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' Required='$req'>$def<CHOICES>$items</CHOICES></Field>"
}

function Xml-Texte   { param($Nom, $Libelle, [switch]$Obligatoire) $r = if ($Obligatoire) {'TRUE'} else {'FALSE'}; "<Field Type='Text' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' MaxLength='255' Required='$r' />" }
function Xml-Date    { param($Nom, $Libelle, [switch]$Obligatoire) $r = if ($Obligatoire) {'TRUE'} else {'FALSE'}; "<Field Type='DateTime' Format='DateOnly' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' Required='$r' />" }
function Xml-DateHeure { param($Nom, $Libelle) "<Field Type='DateTime' Format='DateTime' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }
function Xml-OuiNon  { param($Nom, $Libelle) "<Field Type='Boolean' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)'><Default>0</Default></Field>" }
function Xml-Nombre  { param($Nom, $Libelle) "<Field Type='Number' Decimals='0' Min='0' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }
function Xml-Note    { param($Nom, $Libelle) "<Field Type='Note' NumLines='6' RichText='FALSE' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }
function Xml-Personne { param($Nom, $Libelle) "<Field Type='User' UserSelectionMode='PeopleOnly' UserSelectionScope='0' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }

# Les valeurs de statut doivent rester identiques à celles de App.Formulas (Etapes et Transitions).
$Statuts = @(
    'Reçu',
    'Acceptation technique',
    'Visite médicale',
    'Attente encaissement',
    'Police éditée',
    'Transmis aux archives',
    'Archivé',
    'Suspendu',
    'Résilié'
)

# ---------------------------------------------------------------------------
# 1. Liste EquipeProduction
# ---------------------------------------------------------------------------
$equipe = 'EquipeProduction'
Get-OuCreerListe -Titre $equipe -Url 'EquipeProduction' | Out-Null
Set-PnPField -List $equipe -Identity 'Title' -Values @{ Title = 'Nom affiché' } | Out-Null
Add-Champ $equipe (Xml-Personne 'Membre' 'Membre')
Add-Champ $equipe (Xml-Choix 'Role' 'Rôle' @("Chef d'équipe", 'Gestionnaire', 'Archiviste') -Defaut 'Gestionnaire')
Add-Champ $equipe "<Field Type='Boolean' Name='Actif' StaticName='Actif' DisplayName='Actif'><Default>1</Default></Field>"

# ---------------------------------------------------------------------------
# 2. Liste Bulletins
# ---------------------------------------------------------------------------
$bul = 'Bulletins'
Get-OuCreerListe -Titre $bul -Url 'Bulletins' | Out-Null

# Le champ Titre sert de numéro de bulletin, unique.
Set-PnPField -List $bul -Identity 'Title' -Values @{ Title = 'N° de bulletin'; Indexed = $true } | Out-Null
Set-PnPField -List $bul -Identity 'Title' -Values @{ EnforceUniqueValues = $true } | Out-Null

Write-Host 'Colonnes de réception'
Add-Champ $bul (Xml-Texte 'NumeroBordereau' 'N° de bordereau réseau')
Add-Champ $bul (Xml-Date 'DateReception' 'Date de réception' -Obligatoire)
Add-Champ $bul (Xml-Choix 'ReseauCommercial' 'Réseau commercial' @('Agence', 'Agent général', 'Courtier', 'Bancassurance', 'Vente directe') -Obligatoire)
Add-Champ $bul (Xml-Texte 'Apporteur' 'Apporteur (nom ou code)')
Add-Champ $bul (Xml-Choix 'Produit' 'Produit' @('Épargne / Retraite', 'Prévoyance décès', 'Emprunteur', 'Mixte (épargne + décès)', 'Autre') -Obligatoire)
Add-Champ $bul (Xml-Personne 'ReceptionnePar' 'Réceptionné par')
Add-Champ $bul (Xml-Personne 'AffecteA' 'Gestionnaire')

Write-Host 'Colonnes souscripteur'
Add-Champ $bul (Xml-Texte 'NomSouscripteur' 'Nom du souscripteur' -Obligatoire)
Add-Champ $bul (Xml-Texte 'PrenomsSouscripteur' 'Prénoms')
Add-Champ $bul (Xml-Date 'DateNaissance' 'Date de naissance')
Add-Champ $bul (Xml-Texte 'Telephone' 'Téléphone')
Add-Champ $bul (Xml-Nombre 'CapitalAssure' 'Capital assuré')
Add-Champ $bul (Xml-Nombre 'PrimeAnnuelle' 'Prime annuelle')
Add-Champ $bul (Xml-OuiNon 'VoletDeces' 'Volet décès')
Add-Champ $bul (Xml-OuiNon 'VisiteMedicaleRequise' 'Visite médicale requise')

Write-Host 'Colonnes de suivi'
Add-Champ $bul (Xml-Choix 'Statut' 'Statut' $Statuts -Defaut 'Reçu' -Obligatoire)
Add-Champ $bul (Xml-Texte 'StatutAvantInterruption' 'Statut avant suspension ou résiliation')
Add-Champ $bul (Xml-DateHeure 'DateChangementStatut' 'Dernier changement de statut')

Write-Host 'Colonnes acceptation technique'
Add-Champ $bul (Xml-Choix 'DecisionTechnique' 'Décision technique' @('Accepté', 'Accepté avec surprime', 'Ajourné', 'Refusé'))
Add-Champ $bul (Xml-Date 'DateDecisionTechnique' 'Date de décision technique')

Write-Host 'Colonnes visite médicale'
Add-Champ $bul (Xml-Date 'DateConvocationVM' 'Date de convocation VM')
Add-Champ $bul (Xml-Date 'DateVisiteMedicale' 'Date de visite médicale')
Add-Champ $bul (Xml-Choix 'ResultatVM' 'Résultat VM' @('Favorable', 'Favorable avec surprime', 'Ajourné', 'Défavorable'))

Write-Host 'Colonnes encaissement et police'
Add-Champ $bul (Xml-OuiNon 'Encaisse' 'Prime encaissée')
Add-Champ $bul (Xml-Date 'DateEncaissement' "Date d'encaissement")
Add-Champ $bul (Xml-Texte 'ReferenceEncaissement' "Référence d'encaissement")
Add-Champ $bul (Xml-Texte 'NumeroPolice' 'N° de police')
Add-Champ $bul (Xml-Date 'DateEditionPolice' "Date d'édition de la police")

Write-Host 'Colonnes archives'
Add-Champ $bul (Xml-Date 'DateTransmissionArchives' 'Transmis aux archives le')
Add-Champ $bul (Xml-Texte 'NumeroBoiteArchive' "N° de boîte d'archive")
Add-Champ $bul (Xml-Texte 'EmplacementArchive' 'Emplacement archive')

Write-Host 'Colonnes suspension et résiliation'
Add-Champ $bul (Xml-Date 'DateSuspension' 'Date de suspension')
Add-Champ $bul (Xml-Choix 'MotifSuspension' 'Motif de suspension' @('Pièces manquantes', 'Attente visite médicale', 'Attente encaissement', 'Attente avis médecin-conseil', 'Autre'))
Add-Champ $bul ("<Field Type='Calculated' ResultType='DateTime' Format='DateOnly' Name='DateFinSuspension' StaticName='DateFinSuspension' DisplayName='Fin de suspension (6 mois)'>" +
    "<Formula>=IF(ISBLANK([Date de suspension]),`"`",DATE(YEAR([Date de suspension]),MONTH([Date de suspension])+6,DAY([Date de suspension])))</Formula>" +
    "<FieldRefs><FieldRef Name='DateSuspension' /></FieldRefs></Field>")
Add-Champ $bul (Xml-Date 'DateResiliation' 'Date de résiliation')
Add-Champ $bul (Xml-Choix 'MotifResiliation' 'Motif de résiliation' @('Non encaissement', 'Annulation', 'Refus technique', 'Refus médical', 'Délai de suspension dépassé (6 mois)'))
Add-Champ $bul (Xml-Note 'Commentaires' 'Commentaires')

# Index : indispensables au-delà de 5 000 éléments et pour la délégation Power Apps
foreach ($col in 'Statut', 'AffecteA', 'DateReception', 'NomSouscripteur', 'DateSuspension') {
    Set-PnPField -List $bul -Identity $col -Values @{ Indexed = $true } | Out-Null
}

# Vues
$colonnesVue = @('LinkTitle', 'NomSouscripteur', 'Produit', 'Statut', 'AffecteA', 'DateReception', 'DateChangementStatut')
function Add-Vue {
    param([string] $Titre, [string] $Requete, [string[]] $Champs = $colonnesVue)
    if (-not (Get-PnPView -List $bul -Identity $Titre -ErrorAction SilentlyContinue)) {
        Add-PnPView -List $bul -Title $Titre -Fields $Champs -Query $Requete -RowLimit 100 | Out-Null
        Write-Host "  vue : $Titre"
    }
}
Write-Host 'Vues'
Add-Vue 'Mes dossiers' "<Where><Eq><FieldRef Name='AffecteA' /><Value Type='Integer'><UserID /></Value></Eq></Where><OrderBy><FieldRef Name='DateReception' Ascending='FALSE' /></OrderBy>"
Add-Vue 'En cours de traitement' "<Where><In><FieldRef Name='Statut' /><Values><Value Type='Text'>Reçu</Value><Value Type='Text'>Acceptation technique</Value><Value Type='Text'>Visite médicale</Value><Value Type='Text'>Attente encaissement</Value></Values></In></Where><OrderBy><FieldRef Name='DateReception' /></OrderBy>"
Add-Vue 'Suspendus' "<Where><Eq><FieldRef Name='Statut' /><Value Type='Text'>Suspendu</Value></Eq></Where><OrderBy><FieldRef Name='DateSuspension' /></OrderBy>" @('LinkTitle', 'NomSouscripteur', 'MotifSuspension', 'DateSuspension', 'DateFinSuspension', 'AffecteA')
Add-Vue 'À transmettre aux archives' "<Where><Eq><FieldRef Name='Statut' /><Value Type='Text'>Police éditée</Value></Eq></Where>" @('LinkTitle', 'NomSouscripteur', 'NumeroPolice', 'DateEditionPolice', 'AffecteA')
Add-Vue 'Résiliés' "<Where><Eq><FieldRef Name='Statut' /><Value Type='Text'>Résilié</Value></Eq></Where><OrderBy><FieldRef Name='DateResiliation' Ascending='FALSE' /></OrderBy>" @('LinkTitle', 'NomSouscripteur', 'MotifResiliation', 'DateResiliation', 'AffecteA')

# ---------------------------------------------------------------------------
# 3. Liste HistoriqueBulletins
# ---------------------------------------------------------------------------
$hist = 'HistoriqueBulletins'
Get-OuCreerListe -Titre $hist -Url 'HistoriqueBulletins' | Out-Null
Set-PnPField -List $hist -Identity 'Title' -Values @{ Title = 'N° de bulletin' } | Out-Null
Add-Champ $hist "<Field Type='Number' Decimals='0' Name='BulletinId' StaticName='BulletinId' DisplayName='ID du bulletin' Indexed='TRUE' />"
Add-Champ $hist (Xml-Texte 'AncienStatut' 'Ancien statut')
Add-Champ $hist (Xml-Texte 'NouveauStatut' 'Nouveau statut')
Add-Champ $hist (Xml-DateHeure 'DateAction' 'Date de l''action')
Add-Champ $hist (Xml-Personne 'Acteur' 'Fait par')
Add-Champ $hist (Xml-Note 'Commentaire' 'Commentaire')
Set-PnPField -List $hist -Identity 'BulletinId' -Values @{ Indexed = $true } | Out-Null

# ---------------------------------------------------------------------------
# 4. Données d'exemple (facultatif)
# ---------------------------------------------------------------------------
if ($AvecExemples) {
    Write-Host 'Ajout de bulletins fictifs' -ForegroundColor Cyan
    $aujourdhui = Get-Date
    $exemples = @(
        @{ Title = 'BA-TEST-0001'; NomSouscripteur = 'KOUASSI'; PrenomsSouscripteur = 'Aya'; Produit = 'Épargne / Retraite'; ReseauCommercial = 'Agence'; DateReception = $aujourdhui.AddDays(-2); Statut = 'Reçu'; VoletDeces = $false; VisiteMedicaleRequise = $false; CapitalAssure = 0; PrimeAnnuelle = 300000 },
        @{ Title = 'BA-TEST-0002'; NomSouscripteur = 'TRAORE'; PrenomsSouscripteur = 'Moussa'; Produit = 'Prévoyance décès'; ReseauCommercial = 'Courtier'; DateReception = $aujourdhui.AddDays(-10); Statut = 'Visite médicale'; VoletDeces = $true; VisiteMedicaleRequise = $true; DecisionTechnique = 'Accepté'; DateConvocationVM = $aujourdhui.AddDays(3); CapitalAssure = 25000000; PrimeAnnuelle = 450000 },
        @{ Title = 'BA-TEST-0003'; NomSouscripteur = 'YAO'; PrenomsSouscripteur = 'Koffi'; Produit = 'Emprunteur'; ReseauCommercial = 'Bancassurance'; DateReception = $aujourdhui.AddDays(-20); Statut = 'Attente encaissement'; VoletDeces = $true; VisiteMedicaleRequise = $true; DecisionTechnique = 'Accepté'; ResultatVM = 'Favorable'; DateVisiteMedicale = $aujourdhui.AddDays(-5); CapitalAssure = 40000000; PrimeAnnuelle = 600000 },
        @{ Title = 'BA-TEST-0004'; NomSouscripteur = 'DIALLO'; PrenomsSouscripteur = 'Fatou'; Produit = 'Mixte (épargne + décès)'; ReseauCommercial = 'Agent général'; DateReception = $aujourdhui.AddDays(-170); Statut = 'Suspendu'; StatutAvantInterruption = 'Attente encaissement'; DateSuspension = $aujourdhui.AddDays(-170); MotifSuspension = 'Attente encaissement'; VoletDeces = $true; VisiteMedicaleRequise = $false; DecisionTechnique = 'Accepté'; CapitalAssure = 10000000; PrimeAnnuelle = 240000 },
        @{ Title = 'BA-TEST-0005'; NomSouscripteur = 'KONE'; PrenomsSouscripteur = 'Ibrahim'; Produit = 'Épargne / Retraite'; ReseauCommercial = 'Agence'; DateReception = $aujourdhui.AddDays(-30); Statut = 'Police éditée'; VoletDeces = $false; VisiteMedicaleRequise = $false; DecisionTechnique = 'Accepté'; Encaisse = $true; DateEncaissement = $aujourdhui.AddDays(-12); NumeroPolice = 'POL-TEST-778'; DateEditionPolice = $aujourdhui.AddDays(-8); CapitalAssure = 0; PrimeAnnuelle = 180000 }
    )
    foreach ($e in $exemples) {
        $e.DateChangementStatut = $aujourdhui.AddDays(-1)
        $ajout = Add-PnPListItem -List $bul -Values $e
        Add-PnPListItem -List $hist -Values @{ Title = $e.Title; BulletinId = $ajout.Id; AncienStatut = ''; NouveauStatut = $e.Statut; DateAction = $aujourdhui; Commentaire = 'Donnée de test créée par le script' } | Out-Null
        Write-Host "  + $($e.Title)"
    }
}

Write-Host ''
Write-Host 'Terminé. Pensez à remplir la liste EquipeProduction avec les membres de l''équipe.' -ForegroundColor Green

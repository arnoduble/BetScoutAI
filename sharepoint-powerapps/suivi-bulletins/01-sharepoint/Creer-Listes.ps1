<#
.SYNOPSIS
    Crée les listes SharePoint de l'application "Suivi des BIA" (bulletins d'adhésion individuels).

.DESCRIPTION
    Listes créées ou complétées (le script peut être relancé sans risque) :
      - EquipeProduction    : les acteurs (identifiés par leur nom), leur rôle et leur e-mail
      - Produits            : les codes produit (ex. VSE2) et leur famille
      - LotsTransmission    : un élément par envoi du réseau (fichier de transmission + BIA)
      - Bulletins           : un élément par BIA, identifié par son n° de police (CODE.SUFFIXE)
      - HistoriqueBulletins : une ligne par action (qui, quand, quoi, où se trouve le BIA)
      - Parametres          : domaine e-mail et format, modifiables dans l'appli
    Et une bibliothèque :
      - ExportsBIA          : reçoit les fichiers CSV exportés depuis l'application

.PARAMETER SiteUrl
    Adresse du site, ex. https://votretenant.sharepoint.com/sites/Production

.PARAMETER ClientId
    Id de l'application Entra ID utilisée par PnP (voir README, étape 1).

.PARAMETER DomaineMail
    Domaine des adresses e-mail, ex. votre-societe.ci

.PARAMETER FormatEmail
    nom (par défaut : nom@domaine), prenom.nom ou nom.prenom

.PARAMETER FichierEquipe
    CSV (séparateur ;) avec les colonnes Nom;Prenoms;Role;Email. Prenoms est facultatif.
    Email peut rester vide : il est alors composé à partir du nom.

.PARAMETER FichierProduits
    CSV (séparateur ;) avec les colonnes Code;Libelle;Famille;VoletDeces (Oui/Non).

.PARAMETER AvecExemples
    Ajoute un lot et 5 BIA fictifs pour tester.
#>
param(
    [Parameter(Mandatory = $true)] [string] $SiteUrl,
    [Parameter(Mandatory = $true)] [string] $ClientId,
    [Parameter(Mandatory = $true)] [string] $DomaineMail,
    [ValidateSet('nom', 'prenom.nom', 'nom.prenom')] [string] $FormatEmail = 'nom',
    [string] $FichierEquipe = (Join-Path $PSScriptRoot 'equipe.csv'),
    [string] $FichierProduits = (Join-Path $PSScriptRoot 'produits.csv'),
    [switch] $AvecExemples
)

$ErrorActionPreference = 'Stop'
Import-Module PnP.PowerShell
Connect-PnPOnline -Url $SiteUrl -Interactive -ClientId $ClientId

# ---------------------------------------------------------------------------
# Utilitaires
# ---------------------------------------------------------------------------
function Esc { param([string] $t) [System.Security.SecurityElement]::Escape($t) }

function Sans-Accents {
    param([string] $s)
    $n = $s.Normalize([Text.NormalizationForm]::FormD)
    -join ($n.ToCharArray() | Where-Object { [Globalization.CharUnicodeInfo]::GetUnicodeCategory($_) -ne 'NonSpacingMark' })
}

# Même règle que dans l'application : nom (et éventuellement premier prénom), sans accents, espaces ni apostrophes.
function Composer-Email {
    param([string] $Nom, [string] $Prenoms)
    $n = (Sans-Accents $Nom.Trim()).ToLower() -replace "[^a-z0-9-]", ''
    if ($FormatEmail -eq 'nom' -or -not $Prenoms) { return "$n@$DomaineMail" }
    $p = (Sans-Accents ($Prenoms.Trim() -split '\s+')[0]).ToLower() -replace "[^a-z0-9-]", ''
    if ($FormatEmail -eq 'nom.prenom') { return "$n.$p@$DomaineMail" }
    return "$p.$n@$DomaineMail"
}

function Get-OuCreerListe {
    param([string] $Titre, [string] $Modele = 'GenericList')
    $url = if ($Modele -eq 'DocumentLibrary') { $Titre } else { "Lists/$Titre" }
    $liste = Get-PnPList -Identity $url -ErrorAction SilentlyContinue
    if (-not $liste) {
        Write-Host "Création de $Titre" -ForegroundColor Cyan
        $liste = New-PnPList -Title $Titre -Url $url -Template $Modele -EnableVersioning -OnQuickLaunch
    }
    else { Write-Host "$Titre existe déjà, on la complète" -ForegroundColor Yellow }
    return $liste
}

function Add-Champ {
    param([string] $Liste, [string] $Xml)
    $nom = ([xml]$Xml).Field.Name
    if (Get-PnPField -List $Liste -Identity $nom -ErrorAction SilentlyContinue) { Write-Host "  = $nom"; return }
    Add-PnPFieldFromXml -List $Liste -FieldXml $Xml | Out-Null
    Write-Host "  + $nom"
}

function Req { param([bool] $b) if ($b) { 'TRUE' } else { 'FALSE' } }
function Xml-Texte     { param($Nom, $Libelle, [switch]$Obligatoire) "<Field Type='Text' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' MaxLength='255' Required='$(Req $Obligatoire.IsPresent)' />" }
function Xml-Date      { param($Nom, $Libelle, [switch]$Obligatoire) "<Field Type='DateTime' Format='DateOnly' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' Required='$(Req $Obligatoire.IsPresent)' />" }
function Xml-DateHeure { param($Nom, $Libelle) "<Field Type='DateTime' Format='DateTime' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }
function Xml-OuiNon    { param($Nom, $Libelle, [int]$Defaut = 0) "<Field Type='Boolean' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)'><Default>$Defaut</Default></Field>" }
function Xml-Nombre    { param($Nom, $Libelle) "<Field Type='Number' Decimals='0' Min='0' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }
function Xml-Note      { param($Nom, $Libelle) "<Field Type='Note' NumLines='6' RichText='FALSE' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' />" }
function Xml-Choix {
    param([string] $Nom, [string] $Libelle, [string[]] $Choix, [string] $Defaut = '', [switch] $Obligatoire)
    $def = if ($Defaut) { "<Default>$(Esc $Defaut)</Default>" } else { '' }
    $items = ($Choix | ForEach-Object { "<CHOICE>$(Esc $_)</CHOICE>" }) -join ''
    "<Field Type='Choice' Format='Dropdown' Name='$Nom' StaticName='$Nom' DisplayName='$(Esc $Libelle)' Required='$(Req $Obligatoire.IsPresent)'>$def<CHOICES>$items</CHOICES></Field>"
}
function Set-Index { param($Liste, [string[]] $Colonnes) foreach ($c in $Colonnes) { Set-PnPField -List $Liste -Identity $c -Values @{ Indexed = $true } | Out-Null } }

# Valeurs partagées avec App.Formulas.pfx : ne pas modifier l'une sans l'autre.
$Roles = @('Responsable production', 'Gestionnaire', 'Visite médicale', 'Édition police', 'Archives')
$Statuts = @('Reçu', 'Production validée', 'Visite médicale', 'Acceptation technique', 'Attente encaissement',
             'Édition police', 'Transmis aux archives', 'Archivé', 'Suspendu', 'Résilié')

# ---------------------------------------------------------------------------
# 1. EquipeProduction
# ---------------------------------------------------------------------------
$eq = 'EquipeProduction'
Get-OuCreerListe $eq | Out-Null
Set-PnPField -List $eq -Identity 'Title' -Values @{ Title = 'Nom affiché' } | Out-Null
Add-Champ $eq (Xml-Texte 'Nom' 'Nom' -Obligatoire)
Add-Champ $eq (Xml-Texte 'Prenoms' 'Prénoms')
Add-Champ $eq (Xml-Texte 'Email' 'E-mail' -Obligatoire)
Add-Champ $eq (Xml-Choix 'Role' 'Rôle' $Roles -Defaut 'Gestionnaire' -Obligatoire)
Add-Champ $eq (Xml-OuiNon 'Actif' 'Actif' 1)
Set-Index $eq @('Email')

if (Test-Path $FichierEquipe) {
    Write-Host "Import de l'équipe depuis $FichierEquipe"
    foreach ($m in (Import-Csv $FichierEquipe -Delimiter ';' -Encoding UTF8)) {
        if (-not $m.Nom -or $m.Nom -like '*A_REMPLIR*') { continue }
        $mail = if ($m.Email) { $m.Email.Trim().ToLower() } else { Composer-Email $m.Nom $m.Prenoms }
        $existe = Get-PnPListItem -List $eq -Query "<View><Query><Where><Eq><FieldRef Name='Email'/><Value Type='Text'>$(Esc $mail)</Value></Eq></Where></Query></View>"
        if ($existe) { Write-Host "  = $mail"; continue }
        Add-PnPListItem -List $eq -Values @{
            Title = $m.Nom.Trim().ToUpper(); Nom = $m.Nom.Trim().ToUpper(); Prenoms = "$($m.Prenoms)".Trim()
            Email = $mail; Role = $m.Role.Trim(); Actif = $true
        } | Out-Null
        Write-Host "  + $mail ($($m.Role))"
    }
}

# ---------------------------------------------------------------------------
# 2. Produits
# ---------------------------------------------------------------------------
$pr = 'Produits'
Get-OuCreerListe $pr | Out-Null
Set-PnPField -List $pr -Identity 'Title' -Values @{ Title = 'Code produit'; Indexed = $true } | Out-Null
Set-PnPField -List $pr -Identity 'Title' -Values @{ EnforceUniqueValues = $true } | Out-Null
Add-Champ $pr (Xml-Texte 'Libelle' 'Libellé')
Add-Champ $pr (Xml-Choix 'Famille' 'Famille' @('Épargne', 'Prévoyance décès', 'Mixte épargne + décès', 'Autre') -Obligatoire)
Add-Champ $pr (Xml-OuiNon 'VoletDeces' 'Volet décès')
Add-Champ $pr (Xml-OuiNon 'Actif' 'Actif' 1)

if (Test-Path $FichierProduits) {
    Write-Host "Import des produits depuis $FichierProduits"
    foreach ($p in (Import-Csv $FichierProduits -Delimiter ';' -Encoding UTF8)) {
        $code = $p.Code.Trim().TrimEnd('.').ToUpper()
        if (-not $code) { continue }
        $existe = Get-PnPListItem -List $pr -Query "<View><Query><Where><Eq><FieldRef Name='Title'/><Value Type='Text'>$(Esc $code)</Value></Eq></Where></Query></View>"
        if ($existe) { Write-Host "  = $code"; continue }
        Add-PnPListItem -List $pr -Values @{ Title = $code; Libelle = $p.Libelle; Famille = $p.Famille; VoletDeces = ($p.VoletDeces -match '^(o|oui|y|yes|1|true)$'); Actif = $true } | Out-Null
        Write-Host "  + $code"
    }
}

# ---------------------------------------------------------------------------
# 3. LotsTransmission
# ---------------------------------------------------------------------------
$lot = 'LotsTransmission'
Get-OuCreerListe $lot | Out-Null
Set-PnPList -Identity "Lists/$lot" -EnableAttachments $true | Out-Null
Set-PnPField -List $lot -Identity 'Title' -Values @{ Title = 'Réf. fichier de transmission'; Indexed = $true } | Out-Null
Add-Champ $lot (Xml-Date 'DateReception' 'Date de réception' -Obligatoire)
Add-Champ $lot (Xml-Texte 'Reseau' 'Réseau / apporteur')
Add-Champ $lot (Xml-Nombre 'NbAnnonces' 'BIA annoncés dans le fichier')
Add-Champ $lot (Xml-Choix 'StatutLot' 'Statut du lot' @('En contrôle', 'Production validée', 'Écart signalé') -Defaut 'En contrôle')
Add-Champ $lot (Xml-Texte 'RecuParEmail' 'Reçu par')
Add-Champ $lot (Xml-Texte 'ValideParEmail' 'Validé par')
Add-Champ $lot (Xml-DateHeure 'DateValidation' 'Date de validation')
Add-Champ $lot (Xml-Note 'Commentaire' 'Commentaire / écart constaté')
Set-Index $lot @('StatutLot', 'DateReception')

# ---------------------------------------------------------------------------
# 4. Bulletins
# ---------------------------------------------------------------------------
$bul = 'Bulletins'
Get-OuCreerListe $bul | Out-Null
Set-PnPField -List $bul -Identity 'Title' -Values @{ Title = 'N° de police'; Indexed = $true } | Out-Null
Set-PnPField -List $bul -Identity 'Title' -Values @{ EnforceUniqueValues = $true } | Out-Null

Write-Host 'Identification'
Add-Champ $bul (Xml-Texte 'CodeProduit' 'Code produit' -Obligatoire)
Add-Champ $bul (Xml-Texte 'NumeroBIA' 'Suffixe du n° de police' -Obligatoire)
Add-Champ $bul (Xml-Texte 'Famille' 'Famille de produit')
Add-Champ $bul "<Field Type='Number' Decimals='0' Name='LotId' StaticName='LotId' DisplayName='ID du lot' />"
Add-Champ $bul (Xml-Texte 'RefLot' 'Réf. fichier de transmission')
Add-Champ $bul (Xml-Date 'DateReception' 'Date de réception' -Obligatoire)
Add-Champ $bul (Xml-Texte 'Reseau' 'Réseau / apporteur')
Add-Champ $bul (Xml-Texte 'SaisiParEmail' 'Saisi par')

Write-Host 'Souscripteur'
Add-Champ $bul (Xml-Texte 'NomSouscripteur' 'Nom du souscripteur' -Obligatoire)
Add-Champ $bul (Xml-Texte 'PrenomsSouscripteur' 'Prénoms')
Add-Champ $bul (Xml-Date 'DateNaissance' 'Date de naissance')
Add-Champ $bul (Xml-Texte 'Telephone' 'Téléphone')
Add-Champ $bul (Xml-Nombre 'CapitalAssure' 'Capital assuré')
Add-Champ $bul (Xml-Nombre 'Prime' 'Prime')
Add-Champ $bul (Xml-OuiNon 'VoletDeces' 'Volet décès')

Write-Host 'Suivi'
Add-Champ $bul (Xml-Choix 'Statut' 'Statut' $Statuts -Defaut 'Reçu' -Obligatoire)
Add-Champ $bul (Xml-Texte 'StatutAvantInterruption' 'Statut avant suspension ou résiliation')
Add-Champ $bul (Xml-DateHeure 'DateChangementStatut' 'Dernier changement de statut')
Add-Champ $bul (Xml-Texte 'AffecteAEmail' 'Attribué à')
Add-Champ $bul (Xml-Texte 'DetenteurEmail' 'Détenteur actuel du BIA')

Write-Host 'Visite médicale et acceptation'
Add-Champ $bul (Xml-Date 'DateConvocationVM' 'Convocation VM')
Add-Champ $bul (Xml-Date 'DateVisiteMedicale' 'Visite médicale passée le')
Add-Champ $bul (Xml-Choix 'ResultatVM' 'Résultat VM' @('Favorable', 'Favorable avec surprime', 'Ajourné', 'Défavorable'))
Add-Champ $bul (Xml-Choix 'DecisionTechnique' 'Décision technique' @('Accepté', 'Accepté avec surprime', 'Ajourné', 'Refusé'))
Add-Champ $bul (Xml-Date 'DateDecisionTechnique' 'Date de décision technique')

Write-Host 'Classement et encaissement'
Add-Champ $bul (Xml-Choix 'ModePaiement' 'Mode de paiement' @('APB', 'OPS', 'OVP'))
Add-Champ $bul (Xml-Texte 'OrganismePayeur' 'Organisme payeur (banque ou entreprise)')
Add-Champ $bul (Xml-Texte 'Placard' 'Placard')
Add-Champ $bul (Xml-Texte 'NumeroBoite' 'N° de boîte de classement')
Add-Champ $bul (Xml-OuiNon 'Encaisse' 'Prime encaissée')
Add-Champ $bul (Xml-Date 'DateEncaissement' "Date d'encaissement")
Add-Champ $bul (Xml-Texte 'ReferenceEncaissement' "Référence d'encaissement")

Write-Host 'Police et archives'
Add-Champ $bul (Xml-Date 'DateEditionPolice' "Date d'édition de la police")
Add-Champ $bul (Xml-Date 'DateTransmissionArchives' 'Transmis aux archives le')
Add-Champ $bul (Xml-OuiNon 'Numerise' 'Numérisé')
Add-Champ $bul (Xml-Date 'DateArchivage' "Date d'archivage physique")
Add-Champ $bul (Xml-Texte 'EmplacementArchive' 'Emplacement aux archives')

Write-Host 'Suspension et résiliation'
Add-Champ $bul (Xml-Date 'DateSuspension' 'Date de suspension')
Add-Champ $bul (Xml-Date 'ProlongationVMJusquAu' "Visite médicale prolongée jusqu'au (arbitrage)")
Add-Champ $bul (Xml-Choix 'MotifSuspension' 'Motif de suspension' @('Visite médicale', 'Pièces manquantes', 'Attente encaissement', 'Attente avis médecin-conseil', 'Autre'))
Add-Champ $bul ("<Field Type='Calculated' ResultType='DateTime' Format='DateOnly' Name='DateFinSuspension' StaticName='DateFinSuspension' DisplayName='Fin de suspension (6 mois)'>" +
    "<Formula>=IF(ISBLANK([Date de suspension]),`"`",DATE(YEAR([Date de suspension]),MONTH([Date de suspension])+6,DAY([Date de suspension])))</Formula>" +
    "<FieldRefs><FieldRef Name='DateSuspension' /></FieldRefs></Field>")
Add-Champ $bul (Xml-Date 'DateResiliation' 'Date de résiliation')
Add-Champ $bul (Xml-Choix 'MotifResiliation' 'Motif de résiliation' @('Non encaissement', 'Annulation', 'Refus technique', 'Refus médical', 'Délai de suspension dépassé (6 mois)'))
Add-Champ $bul (Xml-Note 'Commentaires' 'Commentaires')

Set-Index $bul @('Statut', 'CodeProduit', 'NomSouscripteur', 'LotId', 'DateReception', 'AffecteAEmail', 'DetenteurEmail', 'ModePaiement', 'OrganismePayeur', 'NumeroBoite', 'DateSuspension')

Write-Host 'Vues'
$colVue = @('LinkTitle', 'NomSouscripteur', 'Famille', 'Statut', 'DetenteurEmail', 'ModePaiement', 'OrganismePayeur', 'NumeroBoite', 'DateReception')
function Add-Vue { param($Titre, $Requete, [string[]] $Champs = $colVue)
    if (-not (Get-PnPView -List $bul -Identity $Titre -ErrorAction SilentlyContinue)) {
        Add-PnPView -List $bul -Title $Titre -Fields $Champs -Query $Requete -RowLimit 100 | Out-Null; Write-Host "  vue : $Titre" } }
Add-Vue 'En visite médicale' "<Where><Eq><FieldRef Name='Statut' /><Value Type='Text'>Visite médicale</Value></Eq></Where><OrderBy><FieldRef Name='DateSuspension' /></OrderBy>" @('LinkTitle', 'NomSouscripteur', 'DateSuspension', 'DateFinSuspension', 'DateConvocationVM', 'ResultatVM')
Add-Vue 'APB en boîte' "<Where><Eq><FieldRef Name='ModePaiement' /><Value Type='Text'>APB</Value></Eq></Where><OrderBy><FieldRef Name='Placard' /><FieldRef Name='NumeroBoite' /></OrderBy>"
Add-Vue 'OPS par entreprise' "<Where><Eq><FieldRef Name='ModePaiement' /><Value Type='Text'>OPS</Value></Eq></Where><OrderBy><FieldRef Name='OrganismePayeur' /><FieldRef Name='CodeProduit' /></OrderBy>"
Add-Vue 'Suspendus' "<Where><Eq><FieldRef Name='Statut' /><Value Type='Text'>Suspendu</Value></Eq></Where><OrderBy><FieldRef Name='DateSuspension' /></OrderBy>" @('LinkTitle', 'NomSouscripteur', 'MotifSuspension', 'DateSuspension', 'DateFinSuspension', 'DetenteurEmail')
Add-Vue 'Résiliés' "<Where><Eq><FieldRef Name='Statut' /><Value Type='Text'>Résilié</Value></Eq></Where><OrderBy><FieldRef Name='DateResiliation' Ascending='FALSE' /></OrderBy>" @('LinkTitle', 'NomSouscripteur', 'MotifResiliation', 'DateResiliation', 'StatutAvantInterruption')

# ---------------------------------------------------------------------------
# 5. HistoriqueBulletins
# ---------------------------------------------------------------------------
$hist = 'HistoriqueBulletins'
Get-OuCreerListe $hist | Out-Null
Set-PnPField -List $hist -Identity 'Title' -Values @{ Title = 'N° de police' } | Out-Null
Add-Champ $hist "<Field Type='Number' Decimals='0' Name='BulletinId' StaticName='BulletinId' DisplayName='ID du BIA' />"
Add-Champ $hist (Xml-Texte 'Action' 'Action')
Add-Champ $hist (Xml-Texte 'AncienStatut' 'Ancien statut')
Add-Champ $hist (Xml-Texte 'NouveauStatut' 'Nouveau statut')
Add-Champ $hist (Xml-DateHeure 'DateAction' "Date de l'action")
Add-Champ $hist (Xml-Texte 'ActeurEmail' 'Fait par (e-mail)')
Add-Champ $hist (Xml-Texte 'ActeurNom' 'Fait par')
Add-Champ $hist (Xml-Texte 'DetenteurEmail' 'Détenteur après action')
Add-Champ $hist (Xml-Note 'Commentaire' 'Commentaire')
Set-Index $hist @('BulletinId', 'ActeurEmail')

# ---------------------------------------------------------------------------
# 6. Paramètres modifiables depuis l'application
# ---------------------------------------------------------------------------
$par = 'Parametres'
Get-OuCreerListe $par | Out-Null
Set-PnPField -List $par -Identity 'Title' -Values @{ Title = 'Clé'; Indexed = $true } | Out-Null
Add-Champ $par (Xml-Texte 'Valeur' 'Valeur')
if (-not (Get-PnPListItem -List $par -Query "<View><Query><Where><Eq><FieldRef Name='Title'/><Value Type='Text'>DomaineMail</Value></Eq></Where></Query></View>")) {
    Add-PnPListItem -List $par -Values @{ Title = 'DomaineMail'; Valeur = $DomaineMail } | Out-Null
    Add-PnPListItem -List $par -Values @{ Title = 'FormatEmail'; Valeur = $FormatEmail } | Out-Null
}

# ---------------------------------------------------------------------------
# 7. Bibliothèque des exports Excel
# ---------------------------------------------------------------------------
Get-OuCreerListe 'ExportsBIA' 'DocumentLibrary' | Out-Null

# ---------------------------------------------------------------------------
# 8. Exemples
# ---------------------------------------------------------------------------
if ($AvecExemples) {
    Write-Host 'Ajout de données fictives' -ForegroundColor Cyan
    $j = Get-Date
    if (-not (Get-PnPListItem -List $pr -Query "<View><Query><Where><Eq><FieldRef Name='Title'/><Value Type='Text'>TESTE</Value></Eq></Where></Query></View>")) {
        Add-PnPListItem -List $pr -Values @{ Title = 'TESTE'; Libelle = 'Produit test épargne'; Famille = 'Épargne'; VoletDeces = $false; Actif = $true } | Out-Null
        Add-PnPListItem -List $pr -Values @{ Title = 'TESTD'; Libelle = 'Produit test décès'; Famille = 'Prévoyance décès'; VoletDeces = $true; Actif = $true } | Out-Null
    }
    $l = Add-PnPListItem -List $lot -Values @{ Title = 'TRANSMISSION-TEST-001'; DateReception = $j.AddDays(-3); Reseau = 'Agence test'; NbAnnonces = 5; StatutLot = 'En contrôle' }
    $bia = @(
        @{ Code = 'TESTE'; Num = '000001'; Fam = 'Épargne';          Deces = $false; Nom = 'KOUASSI'; Pre = 'Aya' },
        @{ Code = 'TESTE'; Num = '000002'; Fam = 'Épargne';          Deces = $false; Nom = 'KONE';    Pre = 'Ibrahim' },
        @{ Code = 'TESTD'; Num = '000003'; Fam = 'Prévoyance décès'; Deces = $true;  Nom = 'TRAORE';  Pre = 'Moussa' },
        @{ Code = 'TESTD'; Num = '000004'; Fam = 'Prévoyance décès'; Deces = $true;  Nom = 'YAO';     Pre = 'Koffi' }
    )
    foreach ($b in $bia) {
        $police = "$($b.Code).$($b.Num)"
        $it = Add-PnPListItem -List $bul -Values @{
            Title = $police; CodeProduit = $b.Code; NumeroBIA = $b.Num; Famille = $b.Fam; LotId = $l.Id; RefLot = 'TRANSMISSION-TEST-001'
            DateReception = $j.AddDays(-3); Reseau = 'Agence test'; NomSouscripteur = $b.Nom; PrenomsSouscripteur = $b.Pre
            VoletDeces = $b.Deces; Statut = 'Reçu'; DateChangementStatut = $j.AddDays(-3); Prime = 250000
        }
        Add-PnPListItem -List $hist -Values @{ Title = $police; BulletinId = $it.Id; Action = 'Réception'; NouveauStatut = 'Reçu'; DateAction = $j; Commentaire = 'Donnée de test' } | Out-Null
        Write-Host "  + $police"
    }
    Write-Host '  Le lot annonce 5 BIA et en contient 4 : il doit apparaître en écart dans l''appli.'
}

Write-Host ''
Write-Host 'Terminé.' -ForegroundColor Green

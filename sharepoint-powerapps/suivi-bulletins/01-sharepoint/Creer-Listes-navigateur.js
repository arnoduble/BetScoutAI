/*
  Suivi des BIA : création des listes SharePoint depuis le navigateur, sans PowerShell.

  Mode d'emploi :
   1. Ouvrez la page d'accueil du site SharePoint (connecté avec un compte propriétaire du site).
   2. Touche F12 > onglet "Console".
      Si le navigateur refuse le collage, tapez d'abord : allow pasting   (ou "autoriser le collage") puis Entrée.
   3. Collez tout ce script, puis Entrée. Comptez 2 à 4 minutes.
   4. Quand "Terminé" s'affiche en vert, actualisez la page : les listes apparaissent dans le contenu du site.

  Le script peut être relancé sans risque : il ne recrée pas ce qui existe déjà.
  Il produit les mêmes listes que Creer-Listes.ps1 (sans les vues SharePoint, facultatives).
*/
(async () => {
  const log = (m, c) => console.log('%c' + m, 'color:' + (c || '#0B3C6D') + ';font-weight:600');
  const ctx = window._spPageContextInfo || {};
  const base = ctx.webAbsoluteUrl || (location.origin + location.pathname.split('/').slice(0, 3).join('/'));
  if (!/\/sites\/[^/]+$/i.test(base)) {
    log("Ouvrez d'abord la page d'accueil du site SharePoint, puis recollez le script.", 'red');
    return;
  }
  const V = 'application/json;odata=verbose';
  let digest = '';

  async function api(method, path, body, extra) {
    const headers = Object.assign({ Accept: V, 'X-RequestDigest': digest }, extra || {});
    if (body !== undefined) headers['Content-Type'] = V;
    const r = await fetch(base + '/_api/' + path, {
      method, headers, credentials: 'include', body: body === undefined ? undefined : JSON.stringify(body)
    });
    if (r.status === 404 && method === 'GET') return null;
    const txt = await r.text();
    if (!r.ok) {
      let msg = txt;
      try { msg = JSON.parse(txt).error.message.value; } catch (e) { /* texte brut */ }
      throw new Error(method + ' ' + path + ' -> ' + r.status + ' : ' + String(msg).slice(0, 300));
    }
    return txt ? JSON.parse(txt).d : {};
  }

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&apos;').replace(/"/g, '&quot;');
  const req = r => (r ? 'TRUE' : 'FALSE');
  const T = (n, l, r) => `<Field Type='Text' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}' MaxLength='255' Required='${req(r)}' />`;
  const D = (n, l, r) => `<Field Type='DateTime' Format='DateOnly' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}' Required='${req(r)}' />`;
  const DH = (n, l) => `<Field Type='DateTime' Format='DateTime' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}' />`;
  const B = (n, l, def) => `<Field Type='Boolean' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}'><Default>${def ? 1 : 0}</Default></Field>`;
  const N = (n, l) => `<Field Type='Number' Decimals='0' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}' />`;
  const M = (n, l) => `<Field Type='Note' NumLines='6' RichText='FALSE' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}' />`;
  const C = (n, l, choix, def, r) => `<Field Type='Choice' Format='Dropdown' Name='${n}' StaticName='${n}' DisplayName='${esc(l)}' Required='${req(r)}'>` +
    (def ? `<Default>${esc(def)}</Default>` : '') + '<CHOICES>' + choix.map(x => `<CHOICE>${esc(x)}</CHOICE>`).join('') + '</CHOICES></Field>';

  const L = t => `web/lists/GetByTitle('${t}')`;

  async function liste(titre, modele) {
    let l = await api('GET', L(titre) + '?$select=Id,ListItemEntityTypeFullName');
    if (!l) {
      await api('POST', 'web/lists', { __metadata: { type: 'SP.List' }, BaseTemplate: modele || 100, Title: titre, EnableVersioning: true });
      l = await api('GET', L(titre) + '?$select=Id,ListItemEntityTypeFullName');
      log('Liste créée : ' + titre);
    } else {
      log('Liste déjà présente, on la complète : ' + titre, '#6B7280');
    }
    return l;
  }

  async function colonnes(titre, defs) {
    const r = await api('GET', L(titre) + '/fields?$select=InternalName&$top=1000');
    const existe = new Set(r.results.map(f => f.InternalName));
    for (const xml of defs) {
      const nom = /\sName='([^']+)'/.exec(xml)[1];
      if (existe.has(nom)) continue;
      await api('POST', L(titre) + '/fields/createfieldasxml', {
        parameters: { __metadata: { type: 'SP.XmlSchemaFieldCreationInformation' }, SchemaXml: xml, Options: 24 }
      });
      existe.add(nom);
      log('   + ' + nom);
    }
  }

  async function champ(titre, nom, props) {
    await api('POST', L(titre) + `/fields/getbyinternalnameortitle('${nom}')`,
      Object.assign({ __metadata: { type: 'SP.Field' } }, props), { 'X-HTTP-Method': 'MERGE', 'IF-MATCH': '*' });
  }

  async function index(titre, noms) {
    for (const n of noms) await champ(titre, n, { Indexed: true });
  }

  async function ajouterSiAbsent(l, titre, filtre, valeurs) {
    const r = await api('GET', L(titre) + '/items?$select=Id&$top=1&$filter=' + encodeURIComponent(filtre));
    if (r.results.length) return false;
    await api('POST', L(titre) + '/items', Object.assign({ __metadata: { type: l.ListItemEntityTypeFullName } }, valeurs));
    return true;
  }

  const ROLES = ['Responsable production', 'Gestionnaire', 'Visite médicale', 'Édition police', 'Archives'];
  const STATUTS = ['Reçu', 'Production validée', 'Visite médicale', 'Acceptation technique', 'Attente encaissement',
    'Édition police', 'Transmis aux archives', 'Archivé', 'Suspendu', 'Résilié'];

  try {
    digest = (await api('POST', 'contextinfo')).GetContextWebInformation.FormDigestValue;
    log('Site : ' + base);

    // 1. EquipeProduction
    const eq = await liste('EquipeProduction');
    await colonnes('EquipeProduction', [
      T('Nom', 'Nom', true), T('Prenoms', 'Prénoms'), T('Email', 'E-mail', true),
      C('Role', 'Rôle', ROLES, 'Gestionnaire', true), B('Actif', 'Actif', true)
    ]);
    await champ('EquipeProduction', 'Title', { Title: 'Nom affiché' });
    await index('EquipeProduction', ['Email']);

    // 2. Produits
    await liste('Produits');
    await colonnes('Produits', [
      T('Libelle', 'Libellé'),
      C('Famille', 'Famille', ['Épargne', 'Prévoyance décès', 'Mixte épargne + décès', 'Autre'], '', true),
      B('VoletDeces', 'Volet décès', false), B('Actif', 'Actif', true)
    ]);
    await champ('Produits', 'Title', { Title: 'Code produit', Indexed: true });
    await champ('Produits', 'Title', { EnforceUniqueValues: true });

    // 3. LotsTransmission
    await liste('LotsTransmission');
    await colonnes('LotsTransmission', [
      D('DateReception', 'Date de réception', true), T('Reseau', 'Réseau / apporteur'), N('NbAnnonces', 'BIA annoncés dans le fichier'),
      C('StatutLot', 'Statut du lot', ['En contrôle', 'Production validée', 'Écart signalé'], 'En contrôle'),
      T('RecuParEmail', 'Reçu par'), T('ValideParEmail', 'Validé par'), DH('DateValidation', 'Date de validation'),
      M('Commentaire', 'Commentaire / écart constaté')
    ]);
    await champ('LotsTransmission', 'Title', { Title: 'Réf. fichier de transmission', Indexed: true });
    await index('LotsTransmission', ['StatutLot', 'DateReception']);

    // 4. Bulletins
    await liste('Bulletins');
    await colonnes('Bulletins', [
      T('CodeProduit', 'Code produit', true), T('NumeroBIA', 'Suffixe du n° de police', true), T('Famille', 'Famille de produit'),
      N('LotId', 'ID du lot'), T('RefLot', 'Réf. fichier de transmission'), D('DateReception', 'Date de réception', true),
      T('Reseau', 'Réseau / apporteur'), T('SaisiParEmail', 'Saisi par'),
      T('NomSouscripteur', 'Nom du souscripteur', true), T('PrenomsSouscripteur', 'Prénoms'), D('DateNaissance', 'Date de naissance'),
      T('Telephone', 'Téléphone'), N('CapitalAssure', 'Capital assuré'), N('Prime', 'Prime'), B('VoletDeces', 'Volet décès', false),
      C('Statut', 'Statut', STATUTS, 'Reçu', true), T('StatutAvantInterruption', 'Statut avant suspension ou résiliation'),
      DH('DateChangementStatut', 'Dernier changement de statut'), T('AffecteAEmail', 'Attribué à'), T('DetenteurEmail', 'Détenteur actuel du BIA'),
      D('DateConvocationVM', 'Convocation VM'), D('DateVisiteMedicale', 'Visite médicale passée le'),
      C('ResultatVM', 'Résultat VM', ['Favorable', 'Favorable avec surprime', 'Ajourné', 'Défavorable']),
      C('DecisionTechnique', 'Décision technique', ['Accepté', 'Accepté avec surprime', 'Ajourné', 'Refusé']),
      D('DateDecisionTechnique', 'Date de décision technique'),
      C('ModePaiement', 'Mode de paiement', ['APB', 'OPS', 'OVP']), T('OrganismePayeur', 'Organisme payeur (banque ou entreprise)'),
      T('Placard', 'Placard'), T('NumeroBoite', 'N° de boîte de classement'), B('Encaisse', 'Prime encaissée', false),
      D('DateEncaissement', "Date d'encaissement"), T('ReferenceEncaissement', "Référence d'encaissement"),
      D('DateEditionPolice', "Date d'édition de la police"), D('DateTransmissionArchives', 'Transmis aux archives le'),
      B('Numerise', 'Numérisé', false), D('DateArchivage', "Date d'archivage physique"), T('EmplacementArchive', 'Emplacement aux archives'),
      D('DateSuspension', 'Date de suspension'), D('ProlongationVMJusquAu', "Visite médicale prolongée jusqu'au (arbitrage)"),
      C('MotifSuspension', 'Motif de suspension', ['Visite médicale', 'Pièces manquantes', 'Attente encaissement', 'Attente avis médecin-conseil', 'Autre']),
      D('DateResiliation', 'Date de résiliation'),
      C('MotifResiliation', 'Motif de résiliation', ['Non encaissement', 'Annulation', 'Refus technique', 'Refus médical', 'Délai de suspension dépassé (6 mois)']),
      M('Commentaires', 'Commentaires')
    ]);
    await champ('Bulletins', 'Title', { Title: 'N° de police', Indexed: true });
    await champ('Bulletins', 'Title', { EnforceUniqueValues: true });
    await index('Bulletins', ['Statut', 'CodeProduit', 'NomSouscripteur', 'LotId', 'DateReception', 'AffecteAEmail',
      'DetenteurEmail', 'ModePaiement', 'OrganismePayeur', 'NumeroBoite', 'DateSuspension']);

    // 5. HistoriqueBulletins
    await liste('HistoriqueBulletins');
    await colonnes('HistoriqueBulletins', [
      N('BulletinId', 'ID du BIA'), T('Action', 'Action'), T('AncienStatut', 'Ancien statut'), T('NouveauStatut', 'Nouveau statut'),
      DH('DateAction', "Date de l'action"), T('ActeurEmail', 'Fait par (e-mail)'), T('ActeurNom', 'Fait par'),
      T('DetenteurEmail', 'Détenteur après action'), M('Commentaire', 'Commentaire')
    ]);
    await champ('HistoriqueBulletins', 'Title', { Title: 'N° de police' });
    await index('HistoriqueBulletins', ['BulletinId', 'ActeurEmail']);

    // 6. Parametres
    const par = await liste('Parametres');
    await colonnes('Parametres', [T('Valeur', 'Valeur')]);
    await champ('Parametres', 'Title', { Title: 'Clé', Indexed: true });
    const moi = String(ctx.userEmail || ctx.userLoginName || '').toLowerCase();
    const domaine = moi.includes('@') ? moi.split('@')[1] : '';
    if (domaine && await ajouterSiAbsent(par, 'Parametres', "Title eq 'DomaineMail'", { Title: 'DomaineMail', Valeur: domaine })) log('   paramètre DomaineMail = ' + domaine);
    if (await ajouterSiAbsent(par, 'Parametres', "Title eq 'FormatEmail'", { Title: 'FormatEmail', Valeur: 'prenom.nom' })) log('   paramètre FormatEmail = prenom.nom');

    // 7. Bibliothèque des exports Excel
    await liste('ExportsBIA', 101);

    // 8. Vous-même dans l'équipe
    if (moi.includes('@')) {
      const local = moi.split('@')[0].split('.');
      const nom = (local.length > 1 ? local.slice(1).join(' ') : local[0]).toUpperCase();
      const prenom = local.length > 1 ? local[0].charAt(0).toUpperCase() + local[0].slice(1) : '';
      let role = window.prompt('Votre rôle dans l\'application ?\n' + ROLES.join(' / '), 'Responsable production');
      if (!ROLES.includes(role)) role = 'Responsable production';
      if (await ajouterSiAbsent(eq, 'EquipeProduction', "Email eq '" + moi.replace(/'/g, "''") + "'",
        { Title: nom, Nom: nom, Prenoms: prenom, Email: moi, Role: role, Actif: true })) {
        log('   Vous êtes ajouté à l\'équipe : ' + nom + ' (' + moi + '), rôle ' + role);
      }
    }

    log('Terminé. Actualisez la page : les listes sont dans "Contenu du site".', '#2E7D32');
  } catch (e) {
    log('Arrêt sur une erreur : ' + e.message, 'red');
    log('Relancez le script : il reprend là où il s\'est arrêté. Si l\'erreur revient, copiez ce message à Claude.', 'red');
  }
})();

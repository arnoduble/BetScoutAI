# IA PronoBet ⚽

Application Android de pronostics football. Elle calcule la probabilité de chaque issue d'un match à partir de données réelles (résultats et cotes) sur plus de 30 championnats et les 3 coupes d'Europe (Ligue des Champions, Ligue Europa, Conference League).

## Télécharger l'APK

Chaque push déclenche la compilation dans GitHub Actions (workflow `Build APK`).
L'APK est publié dans la release **apk-latest** du dépôt (onglet *Releases*), fichier `IA-PronoBet.apk`.
Sur le téléphone : télécharger le fichier, l'ouvrir, autoriser « Installer des applis inconnues ». Les versions suivantes s'installent par-dessus (même clé de signature).

## iPhone (version web)

Le site est publié sur GitHub Pages : **https://arnoduble.github.io/BetScoutAI/**
Sur l'iPhone, ouvre ce lien dans **Safari**, touche **Partager** puis **« Sur l'écran d'accueil »**. L'appli s'ouvre ensuite en plein écran avec son icône.
Le workflow `Site web (iPhone)` publie le site et recopie les données de football-data.co.uk toutes les 3 heures (un navigateur ne peut pas les lire directement). Il tourne depuis la branche `main`.

## Hockey sur glace (NHL)

Bouton **🏒 Hockey** en haut des écrans Matchs, Top IA et Analyse. Données ESPN (calendrier, résultats par période, prolongations, cotes DraftKings le jour du match).
Modèle : Poisson Dixon-Coles sur le temps réglementaire, taux d'égalités à 60 min calibré sur les matchs passés, prolongation / tirs au but, 1re période.
Marchés : 1N2 (60 min), double chance, vainqueur prolongation incluse, totaux, handicap 1,5, les 2 équipes marquent, buts par équipe, prolongation, 1re période, MyCombi.

## Basket (NBA) et tennis (ATP / WTA)

Boutons **🏀 Basket** et **🎾 Tennis** à côté du football et du hockey.
- **NBA** (ESPN) : notes d'attaque et de défense en points, avantage du terrain, Elo, écart et total en loi normale, mélange avec les cotes (vainqueur, handicap, total). Marchés : vainqueur, handicaps, totaux, points par équipe, 1re mi-temps, MyCombi.
- **Tennis** : historique des 12 derniers mois reconstruit depuis ESPN par le workflow `Site web (iPhone)` (`scripts/mirror-tennis.mjs`, publié dans `data/tennis/`), matchs du moment lus en direct. Elo par joueur. Marchés : vainqueur, score exact en sets, nombre de sets, handicap sets, gagne au moins un set, 1er set, MyCombi. Abandon ou forfait = remboursé.

## Fonctionnalités

- **Matchs** : matchs à venir par championnat avec probabilités 1/N/2, buts attendus, pronostic principal et indice de confiance.
- **Fiche match** : plus de 50 marchés (1X2, double chance, remboursé si nul, over/under 0.5 à 5.5, les deux marquent, combinés, buts par équipe, clean sheet, handicaps, mi-temps), scores exacts et carte de chaleur, value bets, forme, tendances, confrontations directes, comparaison modèle / Elo / bookmaker.
- **MyCombi IA** : plusieurs paris sur le même match (résultat, buts, les 2 marquent, buts par équipe, 1re et 2e mi-temps, corners). La probabilité que tout passe est calculée de façon jointe, en tenant compte des liens entre événements. L'IA propose 3 MyCombi par match (Sûr, Équilibré, Audacieux) et tu peux construire le tien, avec ta cote bookmaker pour voir s'il y a de la valeur.
- **Tipster IA** (Top IA) : ne garde que les pronostics où probabilité IA, indice de confiance et cotes du marché sont d'accord, note de 1 à 5 étoiles, combiné du Tipster et suivi réel de sa réussite (testé sur le passé : 82 % de réussite, 86 % pour les 3 étoiles, contre 80 % pour les simples « plus sûrs »).
- **Cartons** (football) : cartons attendus et risque de rouge dans chaque fiche match, 16 marchés (total, par équipe, équipe la plus sanctionnée, rouge oui/non), sélectionnables dans le MyCombi manuel. Modèle par équipe (sanctions reçues / provoquées), loi binomiale négative. Test sur 3 212 matchs : à peine mieux que la moyenne du championnat (+4,5 cartons : 62,3 % contre 60,6 %), donc exclus des coupons IA automatiques ; l'arbitre (connu seulement en Angleterre et en Écosse) n'apportait pas d'amélioration.
- **Coupon C10** (Top IA) : 10 matchs de football (1 par championnat si possible) mélangeant résultat / double chance à cote ~1,40, « +1,5 buts » et « -4,5 buts », en 3 répartitions (Équilibré 4/3/3, Sécurité 2/4/4, Cote 6/2/2), en combiné ou en système 8/10 ou 9/10. Test sur 28 semaines : la répartition Sécurité a gagné le combiné de 10 sept semaines sur 28 (cote moyenne 2,9) ; aucune n'a été rentable sur la durée.
- **BTTS** (Top IA et fiches match) : quand l'IA donne au moins 60 % aux « 2 équipes marquent » et moins de 50 % au favori, l'appli conseille le BTTS Oui plutôt que la victoire du favori. Test sur 4 301 matchs de 16 championnats : 489 matchs concernés, BTTS Oui gagnant 61,6 % du temps contre 48,7 % pour la victoire du favori. L'onglet liste aussi les BTTS Non (moins de 42 %). Pas d'historique des cotes BTTS, donc la rentabilité n'a pas pu être vérifiée.
- **Matchs pièges** (football) : l'appli garde la première cote vue de chaque match (relevé du site toutes les 3 h, `scripts/mirror-odds-open.mjs`, plus celui du téléphone). Si la cote du favori monte d'au moins 5 %, une alerte s'affiche et les paris sur la victoire du favori sont retirés des coupons IA. Test sur 2 006 favoris (cote ≤ 1,80, 16 championnats) : cote en hausse de 5 % ou plus, le favori gagne 57,8 % contre 66,7 % sinon ; hausse de 8 % ou plus, 50,7 %. Le repos entre deux matchs et la fin de saison n'apportaient presque rien ; « IA plus optimiste que les bookmakers » avait trop peu de cas (70) pour être retenu. L'onglet « ⚠️ Pièges » de Top IA liste ces matchs. Une hausse de 15 % ou plus est signalée comme mouvement anormal : c'est le genre d'indice que surveillent les services anti-matchs truqués, mais l'appli ne peut pas prouver qu'un match est truqué.
- **Assistant IA** (bouton 💬 Assistant) : gratuit, sans Internet ni clé API. Il comprend des questions simples en français (« les paris les plus sûrs aujourd'hui », « coupon de 5 matchs », « coupon cote 3 demain », « analyse Chelsea Crystal Palace », « pronostic du Barça », « matchs pièges », « BTTS ce week-end », « pronos NBA demain », « c'est quoi une montante ? ») et répond avec les pronostics de l'appli, avec un bouton pour ajouter les paris au coupon (`www/js/chat.js`). Les réponses sont lues à voix haute (bouton 🔊 sur chaque réponse, lecture automatique désactivable avec « 🔊 Voix / 🔇 Muet ») : module `@capacitor-community/text-to-speech` sur Android, voix du navigateur sur iPhone et sur le web. Le bouton 🎤 permet de poser la question à voix haute : sur Android, un petit module maison (`VoiceInputPlugin.java`) ouvre la reconnaissance vocale de Google ; sur iPhone et sur le web, c'est la dictée du navigateur. L'assistant s'appelle **Dublé** : son image (`www/img/duble*.jpg`, fournie par le propriétaire de l'appli) est animée (respiration, clignement des yeux, anneau vert quand il écoute, anneau orange quand il réfléchit, bouche qui bouge quand il parle). Voix d'homme : voix française masculine si le téléphone en a une, sinon voix grave. À la première ouverture, Dublé se présente, demande comment il peut aider et donne le lien de la chaîne WhatsApp. Ensuite, à chaque retour dans l'appli (au plus toutes les 4 h), il accueille le parieur par son prénom (« je m'appelle … ») avec ses paris en cours. Il connaît toute l'appli (« comment utiliser l'appli ? », « comment marchent les sous-coupons ? », « comment partager sur Betclic ? ») avec un bouton vers la bonne rubrique, crée des coupons sur mesure (« coupon de 30 matchs en 1N2 cote minimum 1,6 avec sous-coupons ») et ne répond jamais « pas compris » : il propose des pistes, puis les paris les plus sûrs, puis le guide. Coupons de 1 (pari simple) à 30 sélections : « un pari simple », « combiné de 25 », « 30 sélections » ; s'il manque des matchs, Dublé élargit la période (48 h, 3 jours, 7 jours, tous les matchs à venir) puis annonce le nombre maximal disponible. Cote visée : « Dublé, je veux une sélection avec la cote de 30 000 » (aussi 30000, 30.000, 30k, 10 mille, 1 million) ; sans nombre de matchs, il en choisit assez pour ~1,65 par sélection et annonce la cote obtenue (environ, ± quelques %), ou le maximum possible. Coupons de tous les sports (« combiné de 10 en hockey », « coupon tennis », « coupon mixte de 30 »). Si la demande est vague (« fais-moi un coupon »), il pose ses questions une par une (sport, nombre de sélections, cote totale oui/non et laquelle, 1N2 oui/non, période) avec des boutons de réponse. Les matchs de football sont préparés en arrière-plan dès l'ouverture, et l'avancement s'affiche pendant l'analyse. Quand il ne peut pas satisfaire la demande (cote trop haute, pas assez de matchs, critères trop stricts, rien de trouvé), il le dit (« 😕 Je ne peux pas … ») et fait toujours une contre-proposition concrète (« 👉 Je te propose plutôt … »). Dublé est la page d'accueil : l'appli s'ouvre toujours sur lui (premier onglet de la barre du bas), il dit bonjour à voix haute au retour (après 4 h) et redemande le prénom s'il ne le connaît pas. Le prénom est demandé dès l'accueil (petit champ) et modifiable dans les Réglages ; il reste sur le téléphone du parieur (chaque appareil a son propre prénom, rien n'est envoyé). Voix : Dublé choisit en priorité une voix d'homme « naturelle » (voix neuronales Google, voix améliorées iPhone) ; dans Réglages → Dublé, on peut choisir la voix, régler la vitesse, tester (▶) et, sur Android, installer des voix de meilleure qualité.
- **Créer mon coupon** (Top IA) : tu choisis le nombre d'équipes (2 à 20) et la cote recherchée ; l'IA compose le coupon principal avec les paris les plus probables pour cette cote, en 1N2, 1N2 + double chance ou tous les paris (cote facultative). Il propose ensuite 10 sous-coupons tirés de la même sélection, au choix : « garder 60 % / 50 % des matchs » (tirage avec une « dose de hasard » réglable de 0 % = les plus sûrs à 100 % = hasard pur, bouton 🎲 Nouveau tirage, chaque match toujours retiré d'au moins un sous-coupon) ou « chance ≥ 50 % / 60 % » ; avec leur cote, leur chance et celle qu'au moins un passe. Les chances sont « prudentes » : jamais plus de 3 points au-dessus de ce que disent les vraies cotes (`targetCoupon`, `subCoupons` dans `picks.js`).
  Test sur 42 semaines passées (18 championnats, l'IA ne connaissant que les matchs d'avant) : aucun coupon de 30 matchs en 1N2 n'est passé (9 erreurs en moyenne) ; sous-coupons 30 matchs 1N2 : 2 gagnés sur 420 ; 20 matchs 1N2 garder 60 % : 14 sur 420 (gain concentré sur une semaine, perte sans elle) ; 20 matchs 1N2 + double chance garder 50 % : 150 sur 420, au moins un gagnant 35 semaines sur 42, mais bilan -25 %. Plus de hasard = moins de sous-coupons gagnants (21 / 14 / 5 pour 0 / 40 / 100 %), d'où 0 % par défaut.
  Options : cote minimum par match (1,60 par défaut, réglable ; en 1N2, un favori trop peu coté est retiré, jamais remplacé par l'outsider) et « écarter les matchs à risque de nul » (activé par défaut). Test sur 5 675 matchs : favori coté 1,60 ou plus gagnant 46,2 % du temps, 47,6 % sans les matchs à risque de nul, 43,3 % sur ces matchs.
- **Risque de match nul** : badge 🟰 « Nul probable » quand l'IA donne 28 % ou plus au nul (cartes de match, listes de paris, 1N2 avec filtre dédié, Créer mon coupon). Test : nul réel ~29 % sur ces matchs, contre 25,5 % en moyenne et 16 % quand l'IA donne moins de 22 %.
- **1N2** (Top IA) : les probabilités 1 / N / 2 de tous les matchs de tous les championnats, groupées par championnat, avec la cote du bookmaker et le pronostic de l'IA (double chance quand aucun résultat ne dépasse 50 %).
- **Mode Mixte** (Top IA) : coupons, synthèse, montante et Tipster sur football, hockey, basket et tennis à la fois, sans dépasser la moitié des sélections dans un même sport.
- **Top IA** : coupons automatiques Safe, Standard, Ambitieux, Millionnaire et un coupon de MyCombi, onglet MyCombi avec le meilleur MyCombi de chaque match, liste des paris les plus sûrs, value bets triés par espérance de gain.
- **Coupon synthèse** (Top IA) : de 3 à 20 sélections parmi les plus sûres, avec la vraie chance de gagner, en combiné ou en système (1 ou 2 erreurs couvertes), et le bilan attendu.
- **Montante** (Top IA) : un coupon par jour à cote ~1,5 (réglable) sur 10 à 20 étapes, avec possibilité de mettre de côté une partie des gains, le plan étape par étape, la chance d'aller au bout et la vérification automatique des résultats.
- **Analyse** : n'importe quelle affiche d'un championnat, avec tes propres cotes et option terrain neutre.
- **Coupon** : cote totale, probabilité réelle, espérance, mise conseillée par le critère de Kelly.
- **Suivi** : historique des paris, vérification automatique des résultats, bankroll, profit, ROI et courbe.
- **Fiabilité IA** : backtest « walk-forward » par championnat (précision, score de Brier comparé au bookmaker, calibration, ROI simulé des value bets).
- **Réglages** : bankroll, devise (€, FCFA, ...), fraction de Kelly, mémoire du modèle, poids Elo et marché, championnats favoris.

## Premium

- **Essai** : 3 jours de Premium offerts à la première ouverture.
- **Gratuit** :
  - matchs, cotes, scores en direct et Suivi ;
  - 3 pronostics à débloquer par jour ;
  - 5 questions à Dublé par jour ;
  - coupons de 5 matchs au plus, sans sous-coupons ;
  - les 3 premiers buteurs ;
  - le nombre de matchs pièges (le détail est Premium).
- **Premium** : 500 F les 3 jours, 1 000 F la semaine, 3 000 F le mois.
- **Paiement** : Wave, Orange Money, MTN MoMo ou Moov Money, aux numéros de `www/premium.json`.
- **Activation** :
  1. Le client envoie sa preuve de paiement et son identifiant d'appareil sur WhatsApp.
  2. Le vendeur crée un code sur la page vendeur du relais : https://duble-relais.bleehuiarnaud.workers.dev/admin (mot de passe = secret GitHub `PREMIUM_PASSWORD`).
  3. Le client colle le code dans 💎 Premium.
- **Validité** : le code ne marche que sur ce téléphone. Le relais le vérifie, et la clé de signature n'est jamais dans l'appli.
- **Limite** : les verrous sont dans l'appli. Une personne très technique pourrait les contourner sur son téléphone, mais elle ne touche pas aux codes.

## Scores en direct

- Football : score, minute, buteurs (avec la minute) et cartons rouges, mis à jour toutes les 60 secondes.
- Où les voir : sur les cartes des matchs, en grand sur la fiche du match (🔴 EN DIRECT / ✅ TERMINÉ) et dans le Suivi des coupons.
- Source : tableau des scores public d'ESPN, gratuit et sans clé.
- Ces scores ne changent pas les pronostics : ils servent seulement à suivre les matchs.

## Dublé intelligent (API Claude)

Les questions que Dublé ne sait pas traiter, et les questions de réflexion (« pourquoi… », « est-ce que je peux… », « que penses-tu de… »), sont confiées à Claude (Anthropic) avec un résumé des calculs de l'appli (paris sûrs, matchs, probabilités, cotes, absents, buteurs, pièges) ; Claude ne doit utiliser que ces chiffres. Les demandes de listes et de coupons restent traitées dans l'appli, instantanément et gratuitement.

La clé Claude n'est jamais dans l'appli : elle est gardée par un relais Cloudflare Workers (`relay/`, SDK officiel `@anthropic-ai/sdk`) qui impose les instructions de Dublé, le modèle (`MODEL`, `claude-haiku-5-5`, réflexion `EFFORT=low` ; repli automatique en cas de refus avec les modèles Opus), des limites de taille et 30 questions par heure et par adresse. Le workflow « Relais Dublé » l'installe chez Cloudflare (secrets GitHub `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ANTHROPIC_API_KEY`). L'appli lit l'adresse du relais dans `relay.json` sur le site ; réglage « 🧠 Dublé intelligent » dans les Réglages.

## Le modèle

**Buteurs (API-Football Pro)** : statistiques des joueurs récupérées une fois par jour (`scripts/mirror-players.mjs`, `data/players.json`). Chance de marquer = 1 - exp(-(base du poste + 1,1 × buts attendus de l'équipe × part lissée du joueur × minutes/90)), titulaires probables ou composition officielle, blessés exclus. Test sur 142 472 titularisations des 5 grands championnats (`scripts/test-pro-buteurs.mjs`, workflow « Tests Pro ») : log-loss 2025-26 0,2663 contre 0,2723 pour la moyenne par poste, calibration juste de 2 % à 57 %, buteur le plus probable de chaque match annoncé 31,1 % / réel 30,9 %. Passeur décisif et joueur décisif (but OU passe) : même méthode avec les passes décisives (`scripts/test-pro-joueurs.mjs`) ; 2025-26 jamais vue : passeur log-loss 0,2301 contre 0,2348, joueur décisif 0,3745 contre 0,3838, calibrations justes (ex. décisif « 40-50 % » → 46,8 % réel). Carton jaune par joueur : légèrement meilleur que la moyenne par poste mais trop optimiste en haut (annoncé 31,7 %, réel 21,2 %), non retenu. Poids des cotes du marché (`scripts/test-pro-poids.mjs`) : sur 2025-26 jamais vue, Brier 1X2 0,5931 à 30 % → 0,5903 à 70 % → 0,5892 à 90 % → 0,5889 à 100 % ; l'Elo ne change presque rien. Nouveau réglage par défaut : 90 % (football ; les autres sports restent à 30 % en attendant leur test). Tests négatifs (non retenus) : absences pondérées par minutes ou buts (moins bien que le simple comptage des nouveaux absents) et vrais xG à la place de la « pression offensive » (Brier 2025-26 0,5941 contre 0,5931).

**Blessés et suspendus (API-Football)** : récupérés toutes les 3 h par le site (`scripts/mirror-apisports.mjs`, clé dans le secret GitHub `APISPORTS_KEY`, jamais dans l'appli), historique de 3 semaines dans `data/injuries.json`. Les « nouveaux » absents (absents ce match-ci mais pas au précédent) retirent chacun 5 % à l'attaque de leur équipe, sans changer le total de buts, tant que la composition officielle n'est pas publiée. Test walk-forward sur 5 029 matchs des 5 grands championnats (`scripts/backtest-injuries.mjs`, workflow « Test blesses ») : réglage sur 2022-23 et 2023-24, Brier 1X2 sur 2024-25 jamais vue 0,5811 → 0,5804 (30 % de cotes), 0,5758 → 0,5752 (70 %), 0,5864 → 0,5857 (modèle seul).

**Attaquants clés** : meilleurs buteurs de la saison de chaque équipe et composition officielle (ESPN, ~1 h avant le match). Si des buteurs (3 buts ou plus) ne sont pas titulaires, le rapport de force bouge de 50 % de leur part des buts de l'équipe, sans changer le total de buts attendu. Testé sur 1 489 matchs avec les feuilles de match ESPN : Brier 1X2 0,5884 → 0,5863 (avec 30 % de cotes).

**Possession de balle** : possession moyenne récente de chaque équipe (ESPN, demi-vie 120 jours), calculée par le workflow `Site web (iPhone)` (`scripts/mirror-possession.mjs`, publiée dans `data/poss.json`, 30 championnats). L'équipe qui a le plus le ballon voit son attaque renforcée et la défense adverse affaiblie. Testé sur 1 411 matchs des 5 grands championnats : Brier 1X2 0,5932 → 0,5888 (modèle seul), 0,5881 → 0,5851 avec 30 % de cotes.

**Pression offensive (quasi-xG)** : en football, le niveau d'attaque et de défense est calculé sur 30 % de buts, 30 % de tirs cadrés, 20 % de tirs totaux et 20 % de corners (convertis en buts au taux du championnat). Testé sur 2 843 matchs : Brier 1X2 0,6034 → 0,5989, Brier +/-2,5 buts 0,2490 → 0,2425.

Pour les **coupes d'Europe**, chaque club part de son niveau dans son championnat national, corrigé par la force de ce championnat (Premier League > LaLiga > ... > Roumanie). Les résultats européens des 3 coupes, sur 2 saisons, affinent ensuite l'estimation. Calendrier, scores et cotes viennent d'ESPN.


1. **Poisson Dixon-Coles** : force d'attaque et de défense de chaque équipe, avantage du terrain, correction des petits scores (rho estimé). Les matchs sont pondérés par leur ancienneté (demi-vie réglable, 180 jours par défaut) sur la saison en cours et la précédente, avec une régularisation qui évite les extrêmes en début de saison.
2. **Elo** avec bonus d'écart de buts, mélangé au modèle (20 % par défaut).
3. **Cotes du marché** sans marge, mélangées (30 % par défaut) quand elles existent.
4. La matrice des scores est recalibrée sur ces probabilités, puis tous les marchés en découlent de façon cohérente.

Sources : ESPN (coupes d'Europe), [football-data.co.uk](https://www.football-data.co.uk) (résultats, cotes, calendrier) et [openfootball](https://github.com/openfootball/football.json) en secours. Les données sont mises en cache pour un usage hors ligne.

## Développement

```bash
npm install
npm test                 # tests du moteur
npx cap sync android     # copie www/ dans le projet Android
cd android && ./gradlew assembleDebug   # nécessite le SDK Android
```

Le code de l'application est dans `www/` (HTML/CSS/JS sans framework) :
`model.js` (Poisson, Dixon-Coles, Elo), `markets.js` (marchés, Kelly, règlement des paris), `data.js` (téléchargement et cache), `stats.js` (classement, forme, backtest), `picks.js` (coupons IA), `app.js` (interface).

## Avertissement

Les pronostics sont des probabilités, pas des certitudes. Application réservée aux majeurs. Ne mise que ce que tu peux te permettre de perdre.

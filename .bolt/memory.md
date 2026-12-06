# Project memory

## Product intent & audience

- App « Lisière » : plateforme française de lecture/écriture partagée.
- Fonctionnalités clés : salons (6), récits, passerelles, page « Pêle-mêle », mode lecture (modale).
- Audience implicite : lecteurs/écrivains francophones sensibles à une expérience calme et éditoriale.

## Brand personality & voice

- Ton calme, éditorial, littéraire ; français uniquement.
- Valeur : sobriété, respiration, l'histoire avant les chiffres.

## Visual design & UX direction

- Direction voulue par l'utilisateur : minimalisme profond, interfaces moins chargées, plus intuitives, designs innovants — sans casser l'existant ni aller à contre-courant.
- Socle déjà en place : barre latérale avec groupes d'icônes, accueil avec mise en avant de l'histoire et des salons, barre mobile.
- Patterns adoptés : remplacer les blocs de statistiques proéminents par une seule ligne discrète de métriques ; supprimer étiquettes de section redondantes quand icônes/titres suffisent ; séparer les groupes par de fins traits ; éviter les boutons en doublon.
- Cibles d'allègement identifiées pour les prochaines passes : page Pêle-mêle (barres de filtres denses), modale de lecture.

## Decisions, constraints & rationale

- Épure progressive et prudente : priorité aux surfaces les plus visibles (accueil, barre latérale) avant les écrans secondaires.
- Retrait de la bande « tableau de bord » (3 gros chiffres) au profit d'une ligne « X salons · X récits · X passerelles » — réduire la charge visuelle, redonner le focus au contenu.
- Suppression des étiquettes de section répétitives et d'un bouton de réduction en double dans la barre latérale.
- Build + vérification des types passent après modifications.
- Framework : Vite + React.

## Open questions & assumptions

- L'utilisateur doit valider le ton de la première passe avant de continuer.
- Prochains écrans candidats non confirmés : Pêle-mêle, modale de lecture.
- Hypothèse : préférence pour évolution incrémentale plutôt que refonte radicale.
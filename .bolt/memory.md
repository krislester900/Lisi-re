# Project memory

## Product intent & audience

- App « Lisière » : plateforme française de lecture/écriture partagée.
- Fonctionnalités clés : salons (6), récits, passerelles (messagerie privée 1:1), page « Pêle-mêle », mode lecture (modale).
- Audience implicite : lecteurs/écrivains francophones sensibles à une expérience calme et éditoriale.

## Brand personality & voice

- Ton calme, éditorial, littéraire ; français uniquement.
- Valeur : sobriété, respiration, l'histoire avant les chiffres.

## Visual design & UX direction

- Direction : minimalisme profond, interfaces moins chargées, plus intuitives, designs innovants — sans casser l'existant ni aller à contre-courant.
- Socle : barre latérale avec groupes d'icônes, accueil avec mise en avant de l'histoire et des salons, barre mobile.
- Patterns adoptés :
  - Remplacer les blocs de statistiques proéminents par une ligne discrète de métriques ; supprimer compteur/étiquettes redondants quand icônes/titres suffisent.
  - Séparer les groupes par de fins traits ; éviter les boutons en doublon ; boutons à forme arrondie cohérente partout.
  - Onglets/filtres : pastilles textuelles calmes plutôt que boutons encadrés denses ; compteurs discrets, seulement si utile.
  - Listes (conversations) : sélection marquée par fine barre de couleur à gauche, sans bordures visibles sur éléments non sélectionnés.

## Decisions, constraints & rationale

- Épure progressive et prudente : surfaces les plus visibles d'abord (accueil, barre latérale), puis écrans secondaires.
- Retrait de la bande « tableau de bord » (3 gros chiffres) au profit d'une ligne « X salons · X récits · X passerelles ».
- Suppression d'étiquettes de section répétitives et d'un bouton de réduction en double dans la barre latérale.
- Passerelles (messagerie) épurée : en-tête apaisé (étiquette majuscules et compteur retirés), « Nouveau message » en forme arrondie, onglets (Actives/Archivées/Ignorés/Bloqués) en pastilles calmes avec compteurs discrets, liste sans scintillement de bordures.
- Build + vérification des types passent après modifications.
- Framework : Vite + React.

## Open questions & assumptions

- Prochains écrans candidats non confirmés : Pêle-mêle (barres de filtres denses), modale de lecture.
- Hypothèse : préférence pour évolution incrémentale plutôt que refonte radicale.
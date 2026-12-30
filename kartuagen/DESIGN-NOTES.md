# AgentSpend Guard — design notes

Reference class: Mercury (calm fintech surfaces, restrained color), Ramp (spend
controls as product hero, dense but legible data), Linear (tight type hierarchy,
hairline borders, one accent), Stripe (state color discipline, tabular numbers).

## What was wrong before (design-before.png)
- Everything navy: bg, panels, inputs, card all one hue family, zero elevation,
  so nothing reads as foreground. Flat divs, not a product.
- H1 still said the old Indonesian name while the footer said the new one.
- A full-width amber alarm banner shouted SANDBOX before the product spoke.
- The "card" was a gradient rectangle: no chip, no proportions, no holder/expiry
  row, status pill floating. It did not look like a card anyone would issue.
- Four equal boxes, two half-empty. No hero, no focal point, demo CTA buried
  as a ghost button next to Create.
- Type had two sizes and no tracking discipline; numbers not tabular-aligned
  in stats; audit table looked like a debug dump.

## Five principles applied
1. Hierarchy first: nav → one-sentence hero → the card itself as the visual
   anchor → controls → audit. The demo-script CTA is the single primary action
   in the hero; everything else is secondary or ghost.
2. 8pt spacing scale everywhere (8/16/24/32/48), max width 1120, hairline
   borders (#1e242e) instead of shadows on panels; elevation only on the card.
3. Typography: system stack, tight -0.02em headings, 11px uppercase micro
   labels with 0.08em tracking, tabular-nums for every money figure.
4. Color system: near-black neutral base (#07090d / #0e1116 panels), ONE accent
   (mint #34d399) for primary actions and approved state. Amber = consent,
   red = blocked/frozen, used nowhere else. Sandbox honesty is a quiet pill in
   the nav plus one muted line, not an alarm banner.
5. The card is a real object: ISO-ish proportions, deep emerald-to-black mesh
   gradient, gold chip, contactless mark, masked number, holder + expiry row,
   status pill, frozen state desaturates and stamps FROZEN. Verdicts are
   full-width state panels with icon dot; audit log is a product table with
   verdict chips, right-aligned balances, zebra-free hairline rows.

Constraints kept: zero external requests, no CDN fonts, all features and IDs
unchanged, policy.mjs untouched, SANDBOX/MOCK labelling honest.

#!/usr/bin/env bash
# Build the small shop project whose tg output the practical guides quote
# (articles/guide-*.md). Usage: scripts/guide-project/make.sh <empty-dir>
# It needs tg on the PATH. Rerun it, then the commands of a guide, before
# editing that guide's output.
set -euo pipefail

dir="${1:?usage: make.sh <empty-dir>}"
mkdir -p "$dir"
cd "$dir"
if [ -n "$(ls -A)" ]; then echo "make.sh: $dir is not empty" >&2; exit 2; fi

git init -q -b main
git config user.name "Alice Moreau"
git config user.email "alice@example.org"

tg init --yes --agent claude --spec openspec --no-update-check >/dev/null
tg gen team-types.md > Types/team-types.md

mkdir -p src test openspec/specs/checkout

cat > lat.md/lat.md <<'EOF'
# Project

The intent of the shop: its rules, decisions, terms and people, in Markdown that `tg check` validates.

- [[code-ontology]] — shared vocabulary of intent types and typed edges between intent and code
- [[constraints]] — rules the shop cannot change
- [[decisions]] — engineering decisions
- [[product]] — product decisions
- [[glossary]] — terms with one meaning
- [[people]] — who is on the team
- [[agents]] — the coding agents that work here
EOF

cat > lat.md/constraints.md <<'EOF'
---
type: Constraint
---
# Constraints

Rules the shop did not choose and cannot change.

## Prices in integer cents

Money is stored and computed as integer cents, never floats, so totals never round differently on two machines.

- constrains:: [[src/cart.ts#orderTotal]] {strength: must, source: "finance audit 2025"}
- constrains:: [[src/shipping.ts#shippingCost]] {strength: must}

## No card numbers stored

The shop never stores or logs a card number; the payment provider holds it.

- constrains:: [[decisions#Payments through a hosted page]] {strength: must, source: "PCI DSS"}
EOF

cat > lat.md/decisions.md <<'EOF'
---
type: Decision
---
# Decisions

Engineering choices, with their reasons and the options that lost.

## Discounts apply before tax

A discount lowers the net price; tax is computed on what the customer pays.

<option id="before-tax" outcome="chosen">

Subtract the discount from the net price, then add tax. The invoice matches what the customer paid.

</option>

<option id="after-tax" outcome="rejected">

Subtract the discount from the gross price. Simpler to show, but the tax line no longer matches the tax owed.

</option>

- motivated_by:: [[constraints#Prices in integer cents]] {weight: secondary}
- decided_by:: [[people#Alice Moreau]] {role: driver, date: 2026-09-02}

## Payments through a hosted page

The customer types card details on the provider's page, so no card number reaches our servers.

<option id="hosted-page" outcome="chosen">

Redirect to the provider's hosted checkout. We give up control of that page's design.

</option>

<option id="own-form" outcome="rejected">

Our own card form with the provider's API. Full control, and a full PCI audit every year.

</option>

- motivated_by:: [[constraints#No card numbers stored]] {weight: primary}
- decided_by:: [[people#Alice Moreau]] {role: driver, date: 2026-09-10}
- decided_by:: [[people#Dana Okafor]] {role: consulted, date: 2026-09-09}
EOF

cat > lat.md/product.md <<'EOF'
---
type: Decision
openspec: ["checkout#Free shipping", "checkout#Guest checkout"]
---
# Product decisions

What the shop offers its customers and why, decided by product.

## Free shipping from 50 euros

Orders with a net total of 50 euros or more ship free; smaller orders pay a flat 4.90 euros.

<option id="threshold-50" outcome="chosen">

A threshold of 50 euros. The median basket is 38 euros, so the threshold asks for one more item.

</option>

<option id="always-free" outcome="rejected">

Free shipping on every order. It costs more than the margin on baskets under 20 euros.

</option>

<option id="threshold-30" outcome="deferred">

A threshold of 30 euros. Worth a test once we know what the 50 euro threshold does to basket size.

</option>

- motivated_by:: [[glossary#Net total]]
- decided_by:: [[people#Dana Okafor]] {role: driver, date: 2026-10-01}

## Guest checkout before accounts

A customer can order without an account; accounts come later, as an option after the order.

- decided_by:: [[people#Dana Okafor]] {role: driver, date: 2026-10-14}
- decided_by:: [[people#Alice Moreau]] {role: consulted, date: 2026-10-14}
EOF

cat > lat.md/glossary.md <<'EOF'
---
type: Concept
---
# Glossary

Terms that mean one thing in this project.

## Net total

The sum of the line items after discounts and before tax and shipping, in cents.

- defines:: [[src/cart.ts#netTotal]]
EOF

cat > lat.md/people.md <<'EOF'
---
type: Member
---
# People

Who is on the team, with the handle each person approves pull requests with.

## Alice Moreau

@alice, tech lead; answers for checkout and payments code.

- owns:: [[decisions#Discounts apply before tax]]
- owns:: [[decisions#Payments through a hosted page]]

## Dana Okafor

@dana, product manager; decides what the shop offers and what it charges.

- owns:: [[product#Free shipping from 50 euros]]
- owns:: [[product#Guest checkout before accounts]]

## Bob Lindqvist

@bob, developer; works on the cart and on shipping.

- knows_about:: [[src/shipping.ts#shippingCost]] {depth: expert}
EOF

cat > lat.md/agents.md <<'EOF'
---
type: TeamAgent
---
# Agents

The coding agents that work in this repository, and for whom.

## Claude

Claude Code, run by developers on their own machines; proposes and never decides.

- acts_for:: [[people#Bob Lindqvist]] {scope: "src/, test/", autonomy: ask-first}
EOF

cat > openspec/specs/checkout/spec.md <<'EOF'
# Checkout

## Purpose

What a customer pays, and how an order is placed.

## Requirements

### Requirement: Order total

The system SHALL compute the order total from the line items, the discount and the tax rate.

#### Scenario: Discounted order

- **WHEN** a 10 percent discount applies to a net price of 100.00 at 20 percent tax
- **THEN** the total is 108.00

### Requirement: Free shipping

The system SHALL charge no shipping when the net total reaches the free shipping threshold, and a flat rate below it.

#### Scenario: Order at the threshold

- **WHEN** the net total equals the threshold
- **THEN** shipping costs nothing

#### Scenario: Order below the threshold

- **WHEN** the net total is one cent below the threshold
- **THEN** shipping costs the flat rate

### Requirement: Guest checkout

The system SHALL let a customer place an order with an email address and no account.

#### Scenario: Order without an account

- **WHEN** a customer who is not signed in confirms an order with an email address
- **THEN** the order is placed and a confirmation is sent to that address
EOF

cat > src/cart.ts <<'EOF'
export interface Line {
  cents: number;
  quantity: number;
}

export function netTotal(lines: Line[], discountPercent: number): number {
  const sum = lines.reduce((total, line) => total + line.cents * line.quantity, 0);
  return sum - Math.round((sum * discountPercent) / 100);
}

// @TG: implements:: [[openspec:checkout#Order total]]
// @TG: implements:: [[decisions#Discounts apply before tax]]
export function orderTotal(lines: Line[], discountPercent: number, taxPercent: number): number {
  const net = netTotal(lines, discountPercent);
  return net + Math.round((net * taxPercent) / 100);
}
EOF

cat > src/shipping.ts <<'EOF'
// @TG: implements:: [[openspec:checkout#Free shipping]]
// @TG: implements:: [[product#Free shipping from 50 euros]]
export function shippingCost(netCents: number): number {
  const freeFromCents = 5000;
  const flatRateCents = 490;
  return netCents >= freeFromCents ? 0 : flatRateCents;
}
EOF

cat > test/cart.test.ts <<'EOF'
import { expect, it } from 'vitest';
import { orderTotal } from '../src/cart';

// @TG: verifies:: [[openspec:checkout#Order total#Discounted order]]
it('applies the discount before tax', () => {
  expect(orderTotal([{ cents: 10000, quantity: 1 }], 10, 20)).toBe(10800);
});
EOF

# The annotations are written as @TG: above so that tg check, run on the repository that
# holds this script, does not read them as its own; here they get their real spelling.
perl -pi -e 's/\@TG:/\@tg:/' src/cart.ts src/shipping.ts test/cart.test.ts

git add -A
# A fixed date keeps the commit hash, which tg drift and tg review print, the same on every run.
GIT_AUTHOR_DATE="2026-12-26T09:00:00Z" GIT_COMMITTER_DATE="2026-12-26T09:00:00Z" \
  git commit -q -m "The shop: cart, shipping and their intent"
echo "Built the guide project in $dir (branch main)"

# Vibed sandbox proof — AgentSpend Guard

Run 2026-12-30 12:55 WIB against the real Vibed sandbox API (livemode: false on every response, fake balance, no real money, no real card).

1. Balance before: $1,000 fake, 0 cards.
2. Issue online test card `card_test_online_88s0g5o4f6` (AgentSpend Guard, client_ref agentspend-demo): 201, charged $10.05 fake, balance $989.95.
3. Top-up $50: 202 processing, charged $52 fake, card balance $50, last4 2574.
4. Simulate approved purchase HETZNER $12: transaction tx_test_dopo0n7eyq success, card balance $38.
5. Freeze card: status frozen.
6. Simulate declined BETSITE $15: transaction tx_test_rov4t3yf0u declined, balance unchanged $38.
7. Transactions list shows top-up + approved + declined. API balance after: $937.95 fake.

Policy layer proof is separate and local: 54 automated tests, blocked/consent verdicts never reach the issuer (adapter mock-fetch tests). This file proves the issuer side is real sandbox, not mock.

# FourFold Test People (Dummy Data)

These 12 people are seeded with exact attendance histories across the 16 Sundays from `2026-09-06` (leftmost) to `2026-12-20` (rightmost). `P` = present, `A` = absent.

| # | Name | Unit | Status | First visit | Pattern (oldest → `2026-12-20`) | Expected result |
| - | --- | --- | --- | --- | --- | --- |
| 1 | Urgent One | Men | member | `2024-03-10` | `PPPPPPPPPPPPPAAA` | urgent |
| 2 | Urgent Two | Women | member | `2024-05-12` | `PPPPPAPPAPPAAAAA` | urgent |
| 3 | Checkin One | Youth | member | `2025-01-19` | `PPPPPPPPPPPPPPAA` | check in |
| 4 | Checkin Two | Teenagers | member | `2025-02-09` | `PPPPPPPAPPPAPPAA` | check in |
| 5 | Slipping One | Women | member | `2024-07-07` | `PPPPPPPPPPPPAAPA` | slipping |
| 6 | Slipping Two | Children | member | `2024-09-15` | `PAPAPAAPAPAPAPAA` | slipping |
| 7 | New One | Youth | first_timer | `2026-12-06` | `PAA` | new |
| 8 | New Two | Teenagers | first_timer | `2026-11-22` | `PAAAA` | new |
| 9 | Long One | Men | member | `2023-11-05` | `PPPPPPPPAAAAAAAA` | long absent |
| 10 | Long Two | Children | member | `2024-02-04` | `PPPPPPAAAAAAAAAA` | long absent |
| 11 | Regular One | Women | member | `2023-06-18` | `PPPPPPPPPPPPPPPP` | no group |
| 12 | Irregular One | Youth | member | `2025-04-06` | `APAAPAAPAAPAPAAA` | no group |

*(Follow-up classification logic is not built yet — this reference will be used to verify it in a later stage.)*

The Stage 3 seed builder assigns deterministic UUIDs from stable member keys. `seed:check` and the database seed tests use those IDs for people-related totals, so made-up records used to try the Stage 5 forms do not change the expected seed counts.

# Painel Operacional

- /painel-operacao is the single operational workspace: one getOperationBoard read and one useOperationalTracking subscription feed indicators, map, Kanban, alerts and statistics; rules live in src/lib/operation-panel.ts with one predicate per indicator so counts and opened lists agree. Legacy /ops/central and /ops redirect board roles there; finance-only users are redirected to financial screens by financialAreaTarget, preserving additional staff roles. Kanban never writes status.

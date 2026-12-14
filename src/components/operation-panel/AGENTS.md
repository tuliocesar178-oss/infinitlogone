# Painel Operacional

- /painel-operacao is the single operational workspace: one getOperationBoard read and one useOperationalTracking subscription feed indicators, map, Kanban, alerts and statistics; rules live in src/lib/operation-panel.ts with one predicate per indicator so counts and opened lists agree. Legacy /ops/central and /ops redirect board roles there and remain only for staff without board access; Kanban never writes status.

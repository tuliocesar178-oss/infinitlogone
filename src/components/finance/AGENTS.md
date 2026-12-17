# Finance

- Driver payment state changes only through the security-definer payment RPCs (review, register, manage, replace receipt); clients have no write grants, and src/lib/finance-flow.ts mirrors the rules for the UI. Finance queries stay out of the persisted query cache because they carry banking data.

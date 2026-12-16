# Instructions for coding assistants

The current workspace contains tooling only. Node and pnpm run the tooling. Choose the product stack during design.

1. Use the `grill-me` skill to resolve product and architecture choices with the user.
2. Use `architecture-decision-record` for consequential decisions and place records under `docs/decisions/`.
3. Use `technical-design-doc` for substantive behavior and verification. Keep the design index at `docs/design/README.md` when designs exist.
4. Develop new behavior test-first. Run `pnpm verify:push` for the current tooling checks and follow the [setup guide](README.md).
5. Document public contracts, side effects, and important invariants in source where applicable.

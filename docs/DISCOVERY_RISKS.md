# Accepted risks

Open questions and roadmap-review findings the operator accepted instead of resolving.

- **F-10**: HIGH finding: The implementer writes the only new gate, so the five named tests could be stubs or trivial assertions and still pass. Accepted by jej2k5, operator: accept with suggested reason
- **F-11**: HIGH finding: No gate proves `register_typed_evidence` is actually exposed as an MCP tool, not just written as a helper function. Accepted by jej2k5, operator: accept with suggested reason accepted
- **F-12**: HIGH finding: Re-running registration has undefined behavior, so duplicate or stale typed entries can build up in the evidence bundle. Accepted by jej2k5, operator: accept with suggested reason

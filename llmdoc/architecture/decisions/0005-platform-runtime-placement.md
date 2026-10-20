# ADR-0005: Platform-declared Runtime placement

Status: Accepted

Authors maintain one Runtime source while Platforms own different delivery units. Core compiles each entry once and places the same signed main/license Assets using the Platform's safe relative Runtime directory. The existing capability root denotes the delivery-unit root, including workspace and package deliveries. OpenCode places Runtime inside its configuration directory so its Skills retain the conventional sibling lookup.

Finalization cannot relocate inherited Assets: allowing that would weaken ownership and add-only merge guarantees. A placement declaration before contribution provides the required variation without introducing Platform-name branches, another compiler, or output post-processing. Core checks Runtime reference identity, owner and mode; each Platform owns Skill discovery and opts into the shared standard-reference validator where appropriate.

This does not make all generated content identical. Platforms and Extension Contributors may render host-specific formats and invocation guidance from one author source. Private role documents remain Extension Assets rather than automatically becoming native Agents or public Skills. Repeated-build determinism and verified host behavior are separate acceptance claims.

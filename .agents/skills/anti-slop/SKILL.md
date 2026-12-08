---
name: anti-slop
description: >-
  Remove AI-slop code using ponytail principles and AI-slop UI/design/copy using
  design-taste-frontend principles in SwarNote. Use this skill whenever writing,
  refactoring, polishing, or reviewing Django, DRF, or Pydantic backend code,
  React/Tailwind/shadcn/ui components, clinical copy, or PR diffs, or whenever
  code or UI feels bloated, over-abstracted, generic, templated, or "AI-made"
  (including "clean this up", "review before commit", "polish the UI", or "make
  it feel real").
---

# SwarNote Anti-Slop Guide

AI-generated code and interfaces drift toward two failure modes: speculative code bloat (extra layers, unused abstractions, boilerplate) and generic SaaS/AI templates (purple gradients, marketing puffery, decorative cards). In a clinical co-pilot like SwarNote, both hurt reliability—extra code hides bugs in trust boundaries, and noisy UI slows clinicians verifying Nepali–English transcripts, vitals, and dosages.

Pair **minimal, senior-grade code** (`/ponytail`) with **calm, grounded clinical UI and plain copy** (`/design-taste-frontend`).

## Part 1 — Code Anti-Slop (`/ponytail` + `/ponytail-review`)

### Scope before writing
Read [`SPEC.md`](../../../SPEC.md), the touched files, every caller, and related tests first. Fix root causes in shared paths rather than patching a single caller, and finish every caller, fixture, and test your change affects. Skip features, options, and flexibility nobody asked for.

### Smallest complete change ladder
Take the first option that fully works:
1. **Does it need to exist?** Cut unrequested flags, config knobs, single-implementation interfaces, and "for later" hooks.
2. **Reuse what exists.** Match existing helpers, services, serializers, and components in the repo.
3. **Prefer platform primitives.** Use stdlib, Django ORM, DRF, Pydantic v2, and native browser APIs before adding a dependency for a few lines.
4. **Delete before adding.** Keep values in platform-native shapes without redundant DTO mapping. Comment only the *why* in one line when the code cannot show it.
5. **Mark intentional limits.** Document any deliberate shortcut with `# shortcut: <the limit>, <when to upgrade>` (or `// shortcut: ...`).

### SwarNote trust boundaries (never cut)
Simplifying must never weaken clinical safety or server-side integrity:
- Pydantic v2 extraction validation with one repair retry and `502 AI_EXTRACTION_FAILED` fallback.
- Deterministic `needs_verification = true` and `MISSING_DOSAGE` warning when `dose`, `frequency`, or `duration` is missing/blank.
- `evidence_span` offset validation/repair (`null` if quote not found, never broken slice indices).
- Audio upload bounds (`<= 10 MB` -> `413`), empty/corrupt/MIME checks (`400`), and IP throttling (`429`).
- Server-side `X-SwarNote-Role` (`doctor` vs `nurse`) enforcement (`403`) and `signed` visit immutability (`409 VISIT_ALREADY_SIGNED`).
- Structured `{"code", "detail"}` error responses, accessibility semantics, and offline `MockConsultationProvider` tests for non-trivial branches.

### Code-slop red flags to delete on sight
- Single-caller wrapper classes, pass-through service methods, or custom React hooks wrapping a single `useQuery`/`useMutation`.
- Redundant type/schema mirrors where `SPEC.md` already defines one contract.
- Swallowed errors (`except Exception: pass`), silent fallbacks that mask failures, or dead props/options.
- Docstrings or comments narrating *what* obvious lines do instead of *why*.

**Escalate when needed:** Load `/ponytail` (`lite|full|ultra`) while implementing, or `/ponytail-review` / `/ponytail-audit` for full diff and repository audits.

## Part 2 — Design & Copy Anti-Slop (`/design-taste-frontend`)

Clinicians scan SOAP sections, vitals, and `Verify dosage` alerts under time pressure. Visual gimmicks and generic marketing copy erode clinical trust.

### Visual & layout discipline
- **No AI clichés:** Ban violet/lavender gradients, neon glows, glassmorphism blobs, and decorative "AI sparkle" motifs. Use a calm, high-contrast clinical palette: flat light surfaces, crisp borders, neutral typography, semantic amber reserved for `Verify dosage` and warnings, and clear `draft` vs `signed` badges.
- **One cohesive system:** Stick to one button pair, one card style, one radius scale, aligned container edges, and at most two levels of nested boxes.
- **Real clinical UI leads:** Keep the split-screen Nepali–English transcript + editable SOAP/Vitals/Medications workspace front and center. No fake KPI stat strips, invented testimonials, or filler marketing cards.
- **Restrained motion:** Use immediate hover/press states and clean scroll-highlight to `evidence_span`. Avoid scroll-linked fade-ins, card tilt, parallax, or blinking indicators, and honor `prefers-reduced-motion`.
- **Responsive & accessible:** Maintain >= 44px touch targets for primary controls, legible contrast, visible focus rings, explicit field labels (never placeholder-only inputs), and zero horizontal overflow on narrow viewports.

### Copy & microcopy discipline
- **Ban AI-slop words and stock lines:** Cut *seamless, effortless, empower, harness, elevate, robust, cutting-edge, revolutionary, next-gen, game-changer, unlock, delve, holistic, synergy, leverage*, and stock phrases (*"in just a few clicks"*, *"at your fingertips"*, *"It's not just X, it's Y"*, *"The future of..."*).
- **Verb + object actions:** Label buttons with concrete outcomes (`Record consultation`, `Save draft`, `Verify & sign note`, `Export JSON`, `Copy summary`)—never `Get started`, `Learn more`, or `Submit`.
- **Clean, grounded text:** No apologetic captions under panels, no template/markdown residue (`{{...}}`, `##`), no em-dash or exclamation-mark tics in clinical UI, and no default-cast names (*Priya Nair*, *Acme Clinic*)—use grounded synthetic Nepali clinic fixtures.
- **Honest states:** Make empty and error states plain and actionable (mic permission denied -> concise explanation + 1-click sample clips; 0 visits -> clean empty state).

**Escalate when needed:** Load `/design-taste-frontend` (with `copy-lint.mjs` and its browser finish gate) when building standalone landing pages or running full browser visual checks.

## Part 3 — Pre-Commit Anti-Slop Pass

Before finishing a task, run two quick passes and verify the toolchain (`uv run pytest`, `uv run ruff check .`, `pnpm exec tsc --noEmit`):
1. **Code pass:** Delete unused code/abstractions, verify trust boundaries remain intact, and confirm tests cover non-trivial branches.
2. **UI & copy pass:** Scan visible strings for slop words, verify flat clinical hierarchy and amber/draft/signed semantics, and check narrow-viewport layout.

End the check with a compact 3-line summary:
```text
Removed / simplified: <redundant code, copy, or UI chrome cut>
Kept (spec / trust boundary): <safety, validation, or role rules preserved>
Skipped / not checked: <anything intentionally left out or unverified>
```

# Developing Pilcrow

[Back to the README](../README.md) · [Runtime and source layout](runtime-compatibility.md) · [Release guide](releasing.md)

## Build from source

You need Bun 1.4.4+ to build and run the agent. Use Node.js 22.19+ to drive the test suite, Python 3.9+ for Python cases and Expect for PTY cases. See the [release checklist](releasing.md#prepare-a-revision) for the full maintainer toolchain.

```sh
bun install --frozen-lockfile
bun run build
```

To try the built package, run `bun pm pack --ignore-scripts` and install the printed tarball with `bun install --global ./<tarball>`. To try an uncommitted build without replacing your normal `pc`, follow [local visual previews](releasing.md#local-visual-previews).

## Verify changes

```sh
bun run test           # Build and run the tests; Node drives tests, not the agent
bun run spec:validate  # Validate specs and resolve evidence bindings
bun run spec:verify    # Run the bound evidence
```

Behavioral changes start with the [OpenSpec and Focused Spec workflow](../openspec/README.md). Consult the [current specifications](../openspec/specs/) rather than historical experiments for the supported contract.

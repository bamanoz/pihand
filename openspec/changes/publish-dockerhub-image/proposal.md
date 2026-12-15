# Publish a versioned Pilcrow image on Docker Hub

## Why

The existing Docker recipe requires every user to build locally. A public versioned image lets users start the same released Pilcrow CLI with Docker alone, without changing how their workspace and profile are mounted.

## What Changes

- Ship an explicitly published Docker Hub image built from the verified npm release artifact. The first proposed image is `docker.io/valerysidorin/pilcrow:0.5.0` as one multi-platform tag for `linux/arm64` and `linux/amd64`. Both candidates must pass before publication.
- Document the exact versioned image and digest, a plain Docker launch with a persistent profile, and both supported platforms. Preserve the local Docker build route.
- Add an operator-driven release gate with image verification, tag conflict handling, and anonymous download-back. No automatic push, `latest` tag, npm republish, new Git tag, or additional Docker platform in this change.

The Docker platforms match the Linux CPU architectures in the [OMP v19.5.1 release](https://github.com/can1357/oh-my-pi/releases/tag/v19.5.1). The Debian image uses glibc; musl, macOS and Windows standalone binaries are a separate distribution concern.

Use the existing personal namespace `valerysidorin`. This release must not create an organization or require a paid subscription.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `cli-delivery`: versioned OCI distribution and Docker Hub release verification, in addition to the existing npm contract.

## Impact

Repository-root Dockerfile and maintainer release procedure, public Docker Hub artifact, and README/Docker documentation. No change to the `pc` CLI, Pi profile semantics, sandbox guarantees, or the standalone-binary delivery draft. No CC data, host credentials, or profile contents enter the image.

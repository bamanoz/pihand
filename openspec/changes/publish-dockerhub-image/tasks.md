# Tasks

## 1. Prepare and verify the release candidate

- [x] 1.1 After approval, verify Docker Hub authorization, public repository visibility, and safe version-tag policy for docker.io/valerysidorin/pilcrow:0.5.0 using the existing personal account. Stop on ambiguous or conflicting state or if payment is required.
- [x] 1.2 Verify the npm 0.5.0 tarball and build `linux/arm64` and `linux/amd64` candidates with pinned base, OCI labels, and a context containing only the tarball. Check host and Docker VM disk first.
- [ ] 1.3 Add and exercise the release stage reporting and conflict/denial check without writing to the production tag. Bind exact focused evidence for PH-35 and PH-36 in this change scope where executable; retain independent registry evidence for the real publication.
- [ ] 1.4 Exercise both exact candidates in clean containers on their native architectures: version, default non-root startup, workspace access, synthetic provider loopback response, profile write and session resume after replacing the container. Check release contents and runtime config for unintended host data; use no real provider credentials.

Local checkpoint: both exact candidates are built. The PH-35 denial and PH-36 ARM64 examples pass. The personal Docker Hub repository is public and empty, with an immutable rule matching `0.5.0`; ownership, pull/push grant, and tag absence were confirmed. Native AMD64 acceptance is still missing, so do not push. Publication and anonymous download-back stage reporting remain unexercised. Recheck the destination immediately before any publication.

Publication checkpoint (one-time operator exception): `0.5.0` was published and its exact two-platform index resolved anonymously. The earlier pre-publication hold above is superseded for this tag only. Native AMD64 acceptance and full anonymous pull/runtime checks were skipped, so the standard checklist remains open. [Docker Hub lists the published tag](https://hub.docker.com/r/valerysidorin/pilcrow/tags?name=0.5.0).

## 2. Publish and verify the public release

- [ ] 2.1 Recheck authorized ownership, visibility and tag state. Explicitly publish only 0.5.0 as a single OCI index with both verified Linux variants if all gates pass; do not overwrite, publish an incomplete matrix, or add latest.
- [ ] 2.2 Verify the public tag/index digest and its two child manifests. Make unauthenticated clean pulls by digest and run each downloaded platform image on a matching runner; compare both versions to the npm artifact.
- [ ] 2.3 After the public checks succeed, update README, Docker and release docs with the exact tag/digest, platform matrix and persistent profile launch. Validate the OpenSpec delta and execute the relevant evidence; account for any unrelated draft validation failures separately.
- [ ] 2.4 Retain the sanitized release receipt and verify cleanup of task-owned builder, containers, volumes and scratch files. Preserve existing local images and user profiles.

## 0.7.0 release qualification amendment

- [x] Apply the approved [0.7.0 Docker policy](../standalone-binary-delivery/release-0.7.0.md#docker-hub) to the local gate. Keep the smoke runner native-only and exercise the PH-35 receipt and denial cases and the nonmatching engine denial without registry writes.
- [ ] Verify both exact OCI candidates and retain actual Linux arm64 acceptance and Linux amd64 `not_run` separately.
- [ ] For separately authorized publication, attest the exact public index and both children, both clean anonymous pulls and the downloaded native arm64 run. Do not runtime-test amd64 for this release.

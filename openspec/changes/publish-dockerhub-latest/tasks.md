## 1. Prepare and approve

- [x] 1.1 Approve this OpenSpec scope, including the first-promotion-only native AMD64 exception, before altering the public alias or its documentation.
- [x] 1.2 Confirm exact target digest, public repository rights, version-tag immutability and alias state. Verify clean anonymous retrieval for the two published manifests and all referenced blobs; preserve native versus emulated evidence separately.

## 2. Promote and document

- [x] 2.1 Check preflight and conflict denial against a disposable input; with explicit approval, publish only `latest` as the exact existing stable OCI index. Do not modify the versioned tag, repository protection or npm.
- [x] 2.2 Verify through the anonymous registry that `latest`, the version tag and digest reference resolve to the same raw OCI index with both expected children. Retain sanitized outcomes and mark unrun native checks as unrun.
- [x] 2.3 Update README, Docker guide and maintainer checklist. Verify the public registry discovery link, Markdown targets and version-independent examples. Publish only the scoped documentation, preserving unrelated working-tree changes and the release Git tag. Leave normal native acceptance open where it has not run.

## 0.7.0 release qualification amendment

- [x] Update the maintainer checklist to require the matching `0.7.0` versioned verification receipt before alias promotion.
- [ ] Rehearse the full alias preflight without a registry write. Only after separate authorization and a matching versioned receipt, copy the verified index to `latest` and verify anonymous equality with the version and digest references.

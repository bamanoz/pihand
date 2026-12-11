## ADDED Requirements

### Requirement: PH-22 · Public npm delivery

An explicitly approved public release MUST deliver the verified `pihand@<version>` through the public npm registry with `ph` as its sole installed executable. Publication MUST be a separate operator action, never a side effect of local verification or tagging.

<!-- focused-spec:id=PH-22.public-candidate -->
#### Scenario: Explicit public metadata passes the local release gate
- **WHEN** the operator runs the local release command without tagging from a clean committed `pihand` revision configured explicitly for the public npm registry, and the project and installed smoke checks pass
- **THEN** the command emits the verified commit-bound tarball with the exact package name, version, public registry and access settings, and only the `ph` executable
- **AND** it performs no publication and creates no Git tag

#### Scenario: The public npm installation supplies ph
- **WHEN** the authorized operator publishes the verified tarball to the public npm registry on `latest`
- **THEN** an anonymous npm client can resolve `pihand` and the exact published version, retrieve the same verified bytes, and install by package name into an empty prefix with optional dependencies
- **AND** installed `ph --version` and `ph -v` report that pihand version, the native help works, and a fixture turn exercises Bash and JavaScript Eval without installing separate Pi or OMP executables

#### Scenario: The public npm release includes its MIT terms
- **WHEN** a consumer inspects a published pihand release
- **THEN** its npm metadata identifies `MIT` and the tarball contains the MIT license text with the approved copyright notice

#### Scenario: Missing authorization stops the release before a registry write
- **WHEN** the operator cannot confirm the public payload, distribution rights, registry identity or unique version before publication
- **THEN** the operator attempts no registry write and creates no public release Git tag

#### Scenario: Uncertain publication is reconciled before tagging or retrying
- **WHEN** the publish response or public verification is missing, inconsistent or unsuccessful
- **THEN** the operator reconciles the exact registry name, version and digest before retrying a write, and leaves the release untagged until registry consistency and the consumer install are verified

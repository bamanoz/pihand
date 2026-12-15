# Run Pilcrow in Docker

[Back to the README](../README.md) · [Profiles and sessions](usage.md#profiles-and-sessions) · [Maintainer release checklist](releasing.md#publish-the-versioned-docker-hub-image)

[`valerysidorin/pilcrow:latest`](https://hub.docker.com/r/valerysidorin/pilcrow/tags?name=latest) points to the stable Pilcrow image on Docker Hub for `linux/arm64` and `linux/amd64`. The image runs `pc` as a non-root user on Debian with Bun, Bash, Git, Python, and ripgrep.

Use `latest` to follow stable releases. The examples use `--pull=always` so Docker checks the registry instead of reusing a stale local tag. For reproducible deployments, choose an immutable version tag from [Docker Hub tags](https://hub.docker.com/r/valerysidorin/pilcrow/tags) or pin the OCI index by digest (`valerysidorin/pilcrow@sha256:<digest>`).

## Run Pilcrow

On macOS or Linux, open a terminal in the project you want Pilcrow to work on:

```sh
docker run --pull=always --rm -it \
  -v pilcrow-profile:/home/bun/.pi/agent \
  -v "$PWD:/workspace:ro" \
  valerysidorin/pilcrow:latest
```

The image starts `pc` in `/workspace`. Use `/login` on the first run to configure a model provider. Docker creates the named volume `pilcrow-profile` if needed. The container runs with `HOME=/home/bun`, so Pilcrow finds its default profile (`~/.pi/agent`) in that volume. Settings, provider sign-in and default sessions survive container replacement. `--rm` removes the container, not the volume. Nothing is imported from your host Pi profile.

## Resume a session

Reuse the same profile volume, host project and container working directory. To continue the latest session, run:

```sh
docker run --pull=always --rm -it \
  -v pilcrow-profile:/home/bun/.pi/agent \
  -v "$PWD:/workspace:ro" \
  valerysidorin/pilcrow:latest pc --continue
```

Use `pc --resume` to pick a session or `pc --session <path|id>` to select one explicitly. Use a distinct profile volume for each unrelated workspace if you mount them all at `/workspace`; otherwise their sessions share a container working-directory identity. To open a shell instead, put `bash` after the image name.

## Choose what the container can access

The example mounts the project read-only. Remove `:ro` only if you want to grant writes to the whole mounted directory. To work across sibling repositories, mount a common parent and use `-w` to choose where `pc` starts. The working directory alone does not restrict filesystem access.

Networking is available as configured by Docker. Credentials saved in the selected container profile are accessible inside the container. Do not mount your host home, host Pi profile, SSH agent socket or Docker socket. Pilcrow does not provide an additional sandbox for the filesystem, network or credentials exposed to the container.

## Build locally instead

From a release checkout, with Docker, Node.js, and `curl` available, download the npm tarball that matches that checkout. The build context contains only the tarball, not the checkout or your credentials. The [Dockerfile](../Dockerfile) checks the tarball’s SHA-256 before installing it and pins the Bun base by digest.

```sh
(
  set -eu
  version=$(node -p 'require("./package.json").version')
  context=$(mktemp -d)
  trap 'rm -rf "$context"' EXIT
  curl -fsSL "https://registry.npmjs.org/@bamanoz/pilcrow/-/pilcrow-${version}.tgz" \
    -o "$context/pilcrow.tgz"
  docker build -f "$PWD/Dockerfile" -t pilcrow-local:checkout "$context"
)
```

To run the local image, use `pilcrow-local:checkout` and replace `--pull=always` with `--pull=never` in the examples. If the matching npm tarball is not public or the recipe rejects its checksum, use the public image instead of bypassing verification.

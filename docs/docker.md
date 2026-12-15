# Run Pilcrow in Docker

[Back to the README](../README.md) · [Profiles and sessions](usage.md#profiles-and-sessions) · [Maintainer release checklist](releasing.md#publish-the-versioned-docker-hub-image)

[`valerysidorin/pilcrow:0.5.0`](https://hub.docker.com/r/valerysidorin/pilcrow/tags?name=0.5.0) is public on Docker Hub. The OCI index contains `linux/arm64` and `linux/amd64` images and resolves to `sha256:fac90cc01c265680b64dc84c0116bdfb03d6db9a1512c3c6137a2f7e5e4fd8c9`. Native ARM64 was tested before publication; native AMD64 and clean pull-and-run checks were not completed for 0.5.0.

The image runs `pc` as a non-root user on Debian with Bun, Bash, Git, Python, and ripgrep. Use the versioned tag in the examples below; no `latest` tag is published.

## Run Pilcrow

On macOS or Linux, open a terminal in the project you want Pilcrow to work on:

```sh
docker run --rm -it \
  -v pilcrow-profile:/home/bun/.pi/agent \
  -v "$PWD:/workspace:ro" \
  valerysidorin/pilcrow:0.5.0
```

The image starts `pc` in `/workspace`. Use `/login` on the first run to configure a model provider. Docker creates the named volume `pilcrow-profile` if needed. The container runs with `HOME=/home/bun`, so Pilcrow finds its default profile (`~/.pi/agent`) in that volume. Settings, provider sign-in and default sessions survive container replacement. `--rm` removes the container, not the volume. Nothing is imported from your host Pi profile.

## Resume a session

Reuse the same profile volume, host project and container working directory. To continue the latest session, run:

```sh
docker run --rm -it \
  -v pilcrow-profile:/home/bun/.pi/agent \
  -v "$PWD:/workspace:ro" \
  valerysidorin/pilcrow:0.5.0 pc --continue
```

Use `pc --resume` to pick a session or `pc --session <path|id>` to select one explicitly. Use a distinct profile volume for each unrelated workspace if you mount them all at `/workspace`; otherwise their sessions share a container working-directory identity. To open a shell instead, put `bash` after the image name.

## Choose what the container can access

The example mounts the project read-only. Remove `:ro` only if you want to grant writes to the whole mounted directory. To work across sibling repositories, mount a common parent and use `-w` to choose where `pc` starts. The working directory alone does not restrict filesystem access.

Networking is available as configured by Docker. Credentials saved in the selected container profile are accessible inside the container. Do not mount your host home, host Pi profile, SSH agent socket or Docker socket. Pilcrow does not provide an additional sandbox for the filesystem, network or credentials exposed to the container.

## Build locally instead

If you prefer a local build, run this once from the Pilcrow checkout with Docker and `curl` available. The temporary build context contains only the release tarball, not the checkout or your credentials. The project-root [Dockerfile](../Dockerfile) checks the tarball’s SHA-256 before installing it and pins the Bun base by digest.

```sh
(
  set -eu
  context=$(mktemp -d)
  trap 'rm -rf "$context"' EXIT
  curl -fsSL https://registry.npmjs.org/@bamanoz/pilcrow/-/pilcrow-0.5.0.tgz \
    -o "$context/pilcrow.tgz"
  docker build -f "$PWD/Dockerfile" -t pilcrow-local:0.5.0 "$context"
)
```

Use `pilcrow-local:0.5.0` in place of the public image in the examples above.

FROM docker.io/oven/bun:1.4.4-debian@sha256:93d5032fe06d163427822dc1598f420363759bb18155c9cc90eb1be05a64a19e

USER root
RUN apt-get update  && apt-get install -y --no-install-recommends ca-certificates git python3 ripgrep  && rm -rf /var/lib/apt/lists/*

RUN --mount=type=bind,source=pilcrow.tgz,target=/tmp/pilcrow.tgz printf '%s  %s\n' be32fe5972210710bbfeb294c168d59e761d03bb53e0d061d45057a7dfb3e23c /tmp/pilcrow.tgz | sha256sum -c -  && BUN_INSTALL=/opt/pilcrow BUN_INSTALL_CACHE_DIR=/tmp/pilcrow-bun-cache bun install --global --ignore-scripts --no-env-file --registry https://registry.npmjs.org/ /tmp/pilcrow.tgz  && rm -rf /tmp/pilcrow-bun-cache  && install -d -o bun -g bun /workspace /home/bun/.pi/agent

ENV HOME=/home/bun PATH=/opt/pilcrow/bin:$PATH TERM=xterm-256color
USER bun
WORKDIR /workspace
CMD ["pc"]

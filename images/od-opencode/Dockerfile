# Open Design runtime with the OpenCode CLI bundled.
#
# Why this image exists:
#   - ghcr.io/nexu-io/od intentionally ships no agent CLIs: deploy/Dockerfile.local
#     only adds libc6-compat, and deploy/docker-compose.linux.yml mounts host CLIs.
#   - Open Design's API/BYOK mode runs through the `byok-opencode` agent runtime,
#     which needs the `opencode` binary. Without it the web UI refuses every run
#     ("BYOK API runs require OpenCode") and no provider call is ever made.
#   - Installing the `opencode-ai` npm package is the verified headless fix
#     (nexu-io/open-design#8227). VELA_OPENCODE_BIN points the daemon at it, so
#     no Vela/AMR login is required.
#
# Consumed by clusters/casa/apps/open-design in casa-gitops, which mounts a
# writable emptyDir at /home/open-design for OpenCode state.

# renovate: packageName=ghcr.io/nexu-io/od datasource=docker
ARG OD_VERSION=0.27.3
FROM ghcr.io/nexu-io/od:${OD_VERSION}

USER root

# renovate: packageName=opencode-ai datasource=npm
ARG OPENCODE_VERSION=1.18.31

# The upstream base image can predate Alpine's security updates: zlib 1.4-r0
# (CVE-2026-4738), busybox 1.37.0-r31 (CVE-2026-140044) and OpenSSL 3.5.9
# (CVE-2026-107494, CVE-2026-124709). Pull the fixed packages in explicitly.
# git is also upgraded: the base image still ships 2.54.0-r0, which has three
# fixable HIGH CVEs (CVE-2026-105437, CVE-2026-111760, CVE-2026-114466).
RUN apk add --no-cache libc6-compat bash \
    && apk upgrade --no-cache zlib git busybox busybox-binsh ssl_client libcrypto3 libssl3 \
    && npm install --global --omit=dev "opencode-ai@${OPENCODE_VERSION}" \
    && test -x /usr/local/bin/opencode \
    && /usr/local/bin/opencode --version

# The daemon resolves the byok-opencode runtime from VELA_OPENCODE_BIN first
# (apps/daemon/src/runtimes/executables.ts -> resolveAmrOpenCodeExecutable).
ENV VELA_OPENCODE_BIN=/usr/local/bin/opencode

USER open-design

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
ARG OD_VERSION=0.27.4
FROM ghcr.io/nexu-io/od:${OD_VERSION}

USER root

# renovate: packageName=opencode-ai datasource=npm
ARG OPENCODE_VERSION=1.18.31

# The upstream od image bakes a pnpm-deployed daemon node_modules tree that
# still pins cross-spawn 7.0.6, ws 8.21.3 and tar 7.5.22. The runtime ships
# neither a lockfile nor pnpm, so those dependencies cannot be re-resolved
# downstream; overlay fixed releases in place.
#
# cross-spawn and ws move within their major. tar moves to 8.1.8, which fixes
# the remaining tar CVEs but replaces the Node.js stream API that the daemon's
# archive installers use (tar.x(...) piped into stream.pipeline in
# plugins/installer.ts and services/skill-installation.ts).
# patch-daemon-tar.mjs rewrites those compiled call sites to tar 8's
# promise-based extract({ file, ... }) API and fails the build if upstream
# changes them.
# renovate: packageName=cross-spawn datasource=npm
ARG CROSS_SPAWN_VERSION=7.1.1
# renovate: packageName=ws datasource=npm
ARG WS_VERSION=8.23.0
# renovate: packageName=tar datasource=npm
ARG TAR_VERSION=8.1.8

# The upstream base image can predate Alpine's security updates: zlib 1.4-r0
# (CVE-2026-4738), busybox 1.37.0-r31 (CVE-2026-140044) and OpenSSL 3.5.9
# (CVE-2026-107494, CVE-2026-124709). Pull the fixed packages in explicitly.
# git is also upgraded: the base image still ships 2.54.0-r0, which has three
# fixable HIGH CVEs (CVE-2026-105437, CVE-2026-111760, CVE-2026-114466).
#
# npm is needed to install the OpenCode CLI and the overlays above, but not at
# runtime: the daemon command is node-only, and npm bundles its own vulnerable
# tar. Remove it once the image no longer needs it.
COPY patch-daemon-tar.mjs /tmp/patch-daemon-tar.mjs
RUN set -eu; \
    apk add --no-cache libc6-compat bash; \
    apk upgrade --no-cache zlib git busybox busybox-binsh ssl_client libcrypto3 libssl3; \
    npm install --global --omit=dev "opencode-ai@${OPENCODE_VERSION}"; \
    test -x /usr/local/bin/opencode; \
    /usr/local/bin/opencode --version; \
    overlay=/tmp/od-deps; \
    mkdir -p "$overlay"; \
    printf '{"name":"od-overlay","version":"0.0.0","private":true}\n' > "$overlay/package.json"; \
    npm install --prefix "$overlay" --no-save --ignore-scripts --no-audit --no-fund --omit=dev \
        "cross-spawn@${CROSS_SPAWN_VERSION}" "ws@${WS_VERSION}" "tar@${TAR_VERSION}"; \
    for pkg in cross-spawn ws tar; do \
        dests="$(find /app/apps/daemon/node_modules/.pnpm -maxdepth 3 -type d -path "*/node_modules/$pkg")"; \
        test -n "$dests"; \
        case "$pkg" in \
            cross-spawn) want="${CROSS_SPAWN_VERSION}" ;; \
            ws) want="${WS_VERSION}" ;; \
            tar) want="${TAR_VERSION}" ;; \
        esac; \
        for dest in $dests; do \
            rm -rf "$dest"; \
            cp -a "$overlay/node_modules/$pkg" "$dest"; \
            chown -R open-design:open-design "$dest"; \
            got="$(node -p "require('$dest/package.json').version")"; \
            test "$got" = "$want"; \
            node -e "require('$dest')"; \
        done; \
    done; \
    node /tmp/patch-daemon-tar.mjs /app/apps/daemon/dist; \
    rm -f /tmp/patch-daemon-tar.mjs; \
    rm -rf "$overlay"; \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm; \
    /usr/local/bin/opencode --version; \
    test -e /app/apps/daemon/node_modules/tar; \
    node -e 'require("/app/apps/daemon/node_modules/tar")'

# The daemon resolves the byok-opencode runtime from VELA_OPENCODE_BIN first
# (apps/daemon/src/runtimes/executables.ts -> resolveAmrOpenCodeExecutable).
ENV VELA_OPENCODE_BIN=/usr/local/bin/opencode

USER open-design

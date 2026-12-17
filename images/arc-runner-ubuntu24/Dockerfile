#See https://github.com/actions/runner/blob/main/.github/workflows/release.yml
# and https://github.com/actions/runner/blob/main/images/Dockerfile

# Upstream's buildx release binary is linked with Go 1.27.4 and
# golang.org/x/net v0.62.0, which Trivy flags as HIGH; rebuild it from the
# matching tag with Go 1.27.5 and a patched x/net.
FROM --platform=$BUILDPLATFORM golang:1.27.5 AS buildx-build

ARG TARGETOS
ARG TARGETARCH
# renovate: packageName=docker/buildx
ARG BUILDX_VERSION=0.39.1

RUN set -eux; \
    git clone --depth 1 --branch "v${BUILDX_VERSION}" https://github.com/docker/buildx.git /src; \
    cd /src; \
    rm -rf vendor; \
    GOFLAGS=-mod=mod go get golang.org/x/net@v0.64.0; \
    mkdir -p /out; \
    GOTOOLCHAIN=local CGO_ENABLED=0 GOOS="${TARGETOS}" GOARCH="${TARGETARCH}" GOFLAGS=-mod=mod \
      go build -trimpath \
        -ldflags "-s -w -X github.com/docker/buildx/version.Version=v${BUILDX_VERSION} -X github.com/docker/buildx/version.Package=github.com/docker/buildx" \
        -o /out/docker-buildx ./cmd/buildx

# Source: https://github.com/dotnet/dotnet-docker - This changes to Ubuntu 24.04 instead of (22.04) jammy
# and downgraded to dotnet 8 from 9 following upstream
FROM mcr.microsoft.com/dotnet/runtime-deps:8.0-noble AS build

ARG TARGETOS
ARG TARGETARCH
# https://github.com/actions/runner/blob/main/src/runnerversion
# renovate: packageName=actions/runner
ARG RUNNER_VERSION=2.339.1
# packageName=actions/runner-container-hooks
ARG RUNNER_CONTAINER_HOOKS_VERSION=0.7.0
# renovate: packageName=docker/cli datasource=github-tags
ARG DOCKER_VERSION=29.10.2

RUN apt update -y && apt install curl unzip -y

WORKDIR /actions-runner
RUN export RUNNER_ARCH=${TARGETARCH} \
    && if [ "$RUNNER_ARCH" = "amd64" ]; then export RUNNER_ARCH=x64 ; fi \
    && curl -f -L -o runner.tar.gz https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-${TARGETOS}-${RUNNER_ARCH}-${RUNNER_VERSION}.tar.gz \
    && tar xzf ./runner.tar.gz \
    && rm runner.tar.gz

# The runner executes JavaScript actions with Node and never invokes npm.
# Remove the bundled npm (and its CLI shims) instead of carrying its vendored
# tar, which has fixable HIGH CVEs and no npm release on a fixed major yet.
RUN rm -rf /actions-runner/externals/node24/lib/node_modules/npm \
    /actions-runner/externals/node24/bin/npm \
    /actions-runner/externals/node24/bin/npx

RUN curl -f -L -o runner-container-hooks.zip https://github.com/actions/runner-container-hooks/releases/download/v${RUNNER_CONTAINER_HOOKS_VERSION}/actions-runner-hooks-k8s-${RUNNER_CONTAINER_HOOKS_VERSION}.zip \
    && unzip ./runner-container-hooks.zip -d ./k8s \
    && rm runner-container-hooks.zip

RUN curl -f -L -o runner-container-hooks.zip https://github.com/actions/runner-container-hooks/releases/download/v0.8.0/actions-runner-hooks-k8s-0.8.0.zip \
    && unzip ./runner-container-hooks.zip -d ./k8s-novolume \
    && rm runner-container-hooks.zip

RUN export RUNNER_ARCH=${TARGETARCH} \
    && if [ "$RUNNER_ARCH" = "amd64" ]; then export DOCKER_ARCH=x86_64 ; fi \
    && if [ "$RUNNER_ARCH" = "arm64" ]; then export DOCKER_ARCH=aarch64 ; fi \
    && curl -fLo docker.tgz https://download.docker.com/${TARGETOS}/static/stable/${DOCKER_ARCH}/docker-${DOCKER_VERSION}.tgz \
    && tar zxvf docker.tgz \
    && rm -rf docker.tgz

FROM mcr.microsoft.com/dotnet/runtime-deps:8.0-noble

ENV DEBIAN_FRONTEND=noninteractive
ENV RUNNER_MANUALLY_TRAP_SIG=1
ENV ACTIONS_RUNNER_PRINT_LOG_TO_STDOUT=1
ENV ImageOS=ubuntu24

# 'gpg-agent' and 'software-properties-common' are needed for the 'add-apt-repository' command that follows
# Upgrade apt itself: the runtime-deps image ships 2.8.3, which is affected by
# CVE-2026-109518 (fixed in 2.8.4ubuntu0.1).
# Upgrade libc6/libc-bin: the base image ships 2.39-0ubuntu8.9, affected by
# CVE-2026-136270 (fixed in 2.39-0ubuntu8.13).
RUN apt update -y \
    && apt install -y --no-install-recommends sudo lsb-release gpg-agent software-properties-common curl jq unzip \
    && apt-get install -y --no-install-recommends --only-upgrade apt libapt-pkg6.0t64 libc6 libc-bin \
    && rm -rf /var/lib/apt/lists/*

# Configure git-core/ppa based on guidance here:  https://git-scm.com/download/linux
RUN add-apt-repository ppa:git-core/ppa \
    && apt update -y \
    && apt install -y git \
    && rm -rf /var/lib/apt/lists/*

RUN adduser --disabled-password --gecos "" --uid 1001 runner \
    && groupadd docker --gid 123 \
    && usermod -aG sudo runner \
    && usermod -aG docker runner \
    && echo "%sudo   ALL=(ALL:ALL) NOPASSWD:ALL" > /etc/sudoers \
    && echo "Defaults env_keep += \"DEBIAN_FRONTEND\"" >> /etc/sudoers \
    && chmod 777 /home/runner

WORKDIR /home/runner

COPY --chown=runner:docker --from=build /actions-runner .
COPY --from=buildx-build /out/docker-buildx /usr/local/lib/docker/cli-plugins/docker-buildx

RUN install -o root -g root -m 755 docker/* /usr/bin/ && rm -rf docker

USER runner

# renovate: ente-commit
ARG ENTE_SERVER_COMMIT=aaee087cdb436862455fae9fdc03bcb3a8df44c3

# golang:1.26.12 carries stdlib fixes for CVE-2026-97044, CVE-2026-97047,
# CVE-2026-97048, CVE-2026-97049 and CVE-2026-97053.
FROM golang:1.26.12-alpine3.25 AS builder
ARG ENTE_SERVER_COMMIT
ENV CGO_ENABLED=0
RUN apk add --no-cache git
WORKDIR /etc/ente
RUN git init -q \
    && git remote add origin https://github.com/ente-io/ente.git \
    && git fetch -q --depth 1 origin "${ENTE_SERVER_COMMIT}" \
    && git checkout -q FETCH_HEAD
WORKDIR /etc/ente/server
# Upstream pins golang.org/x/net v0.60.0; CVE-2026-78661 is fixed in v0.62.0,
# and CVE-2026-97044 / CVE-2026-97047 are fixed in v0.64.0.
RUN go get golang.org/x/net@v0.64.0
RUN go mod download
RUN --mount=type=cache,target=/root/.cache/go-build \
    go build -trimpath -o museum cmd/museum/main.go

FROM alpine:3.25
ARG ENTE_SERVER_COMMIT
ENV GIT_COMMIT=$ENTE_SERVER_COMMIT
# The runtime base lags Alpine's package errata (OpenSSL, zlib, ...). Apply
# the updates at build time so the image does not ship stale libraries.
RUN apk upgrade --no-cache
# The deployment chart runs the pod as 568:568 (runAsNonRoot, fsGroup 568);
# mirror that in the image so it is non-root without relying on the override.
RUN addgroup -S -g 568 museum \
    && adduser -S -D -u 568 -G museum museum
COPY --from=builder /etc/ente/server/museum /museum
COPY --from=builder /etc/ente/server/configurations /configurations
COPY --from=builder /etc/ente/server/migrations /migrations
COPY --from=builder /etc/ente/server/mail-templates /mail-templates
COPY --from=builder /etc/ente/server/web-templates /web-templates
USER 568:568
CMD ["./museum"]

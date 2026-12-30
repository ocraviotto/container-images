# renovate: ente-commit
ARG ENTE_SERVER_COMMIT=3cec6b9423e906a48f1d5a7af0c28328b46d06fd

# Upstream builds with golang:1.27.5-alpine3.25 and the pinned commit's
# go.mod requires go >= 1.27.0 (toolchain go1.27.5).
FROM golang:1.27.5-alpine3.25 AS builder
ARG ENTE_SERVER_COMMIT
ENV CGO_ENABLED=0
RUN apk add --no-cache git
WORKDIR /etc/ente
RUN git init -q \
    && git remote add origin https://github.com/ente-io/ente.git \
    && git fetch -q --depth 1 origin "${ENTE_SERVER_COMMIT}" \
    && git checkout -q FETCH_HEAD
WORKDIR /etc/ente/server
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

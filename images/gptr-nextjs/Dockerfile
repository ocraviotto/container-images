# Custom production build of the gpt-researcher NextJS frontend.
#
# Why this Dockerfile lives here instead of using an external spec:
#   - The published `gptresearcher/gptr-nextjs` image runs `next dev`
#     (development mode), which compiles on-demand and is unsuitable for
#     production (fails readiness probes, slow, telemetry).
#   - The upstream production Dockerfile (`frontend/nextjs/Dockerfile`) has a
#     latent bug: `@ducanh2912/next-pwa` is a devDependency, but
#     `next.config.mjs` imports it at the top level, so the upstream
#     `npm prune --production` step removes it and `next start` fails to load
#     the config.
#
# This Dockerfile clones the upstream repo at a pinned tag and builds a proper
# production image (`next build` + `next start`) without pruning the PWA
# plugin. See images/gptr-nextjs/README.md for details.

FROM node:24.24.0-alpine AS builder
# renovate: packageName=assafelovic/gpt-researcher
ARG GPTR_VERSION=v3.9.1
RUN apk add --no-cache git
WORKDIR /app
RUN git clone --depth 1 --branch ${GPTR_VERSION} https://github.com/assafelovic/gpt-researcher.git .
WORKDIR /app/frontend/nextjs

# Next.js 14 is EOL and has unpatched image-optimizer RCEs. 15.5.28 is the
# first 15.5.x release that fixes both GHSA-2xp9 and GHSA-2464. Keep React on
# the app's existing 18 line: Next 15.5.28's peer range supports React 18.2+,
# so forcing React 19 would add unrelated type/runtime breakage.
#
# Overrides:
# - jsdom 29.1.1 is what isomorphic-dompurify 3.x requires; upstream's
#   25.0.1 override pulled parse5 7.x, which carries CVE-2026-133245 (DoS via
#   malformed Unicode surrogates), fixed in 8.1.1.
# - parse5 is pinned to 8.1.1 to take the fix on jsdom's 8.x line.
# - undici is a runtime dependency via jsdom; jsdom 29 requires ^7.25.0, so
#   the override moves from 6.x to the latest 7.x.
# - postcss is pinned by Next and is also a direct devDependency (so it is
#   overridden under next).
# - serialize-javascript comes in through workbox/PWA and must be >= 7.1.3.
# - csstype 3.2 added the CSS `path-length` property to CSS.Properties; its
#   "none" value is incompatible with framer-motion 9's MotionStyle and breaks
#   `next build` type checking. Stay on the last 3.1 release.
#
# @ducanh2912/next-pwa moves to dependencies: next.config.mjs imports it at
# startup, so it must survive the production prune below.
RUN node -e ' \
    const fs = require("fs"); \
    const p = JSON.parse(fs.readFileSync("package.json", "utf8")); \
    p.dependencies.next = "15.5.28"; \
    p.dependencies["@ducanh2912/next-pwa"] = (p.devDependencies && p.devDependencies["@ducanh2912/next-pwa"]) || "^10.0.1"; \
    if (p.devDependencies) { \
      delete p.devDependencies["@ducanh2912/next-pwa"]; \
      p.devDependencies["eslint-config-next"] = "15.5.28"; \
    } \
    p.overrides = Object.assign({}, p.overrides, { \
      undici: "7.30.5", \
      jsdom: "29.1.1", \
      parse5: "8.1.1", \
      "serialize-javascript": "7.1.3", \
      csstype: "3.1.3", \
    }); \
    p.overrides.next = Object.assign({}, p.overrides.next, { postcss: "8.5.23" }); \
    fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n"); \
  '

# Next 15 made params/searchParams async. The upstream source targets Next 14,
# so run the official migration codemod instead of turning off type checking.
# The codemod rewrites page/route entries and flags anything it cannot fix.
RUN npx --yes @next/codemod@latest next-async-request-api . --force

RUN npm config set fetch-retries 5 \
    && npm config set fetch-retry-mintimeout 20000 \
    && npm config set fetch-retry-maxtimeout 120000 \
    && npm config set fetch-timeout 600000 \
    && (npm install --legacy-peer-deps --no-audit --no-fund \
        || npm install --legacy-peer-deps --no-audit --no-fund \
        || npm install --legacy-peer-deps --no-audit --no-fund)
RUN npm run build

# Drop build-only dependencies (rollup, terser, linters). The PWA plugin is a
# production dependency now, so next.config.mjs still loads at startup.
RUN npm prune --omit=dev

FROM node:24.24.0-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/frontend/nextjs/package.json ./
COPY --from=builder /app/frontend/nextjs/next.config.mjs ./
COPY --from=builder /app/frontend/nextjs/public ./public
COPY --from=builder /app/frontend/nextjs/.next ./.next
COPY --from=builder /app/frontend/nextjs/node_modules ./node_modules

# The Alpine base can predate security updates: zlib 1.4-r0 (CVE-2026-4738),
# busybox 1.37.0-r31 (CVE-2026-140044) and OpenSSL 3.5.9 (CVE-2026-107494,
# CVE-2026-124709). Pull the fixed packages in, remove the npm CLI (only
# needed to install/build, and it bundles its own dependency tree), and give
# the app tree to the non-root node user.
RUN apk upgrade --no-cache zlib busybox busybox-binsh ssl_client libcrypto3 libssl3 \
    && rm -rf /usr/local/lib/node_modules/npm \
    /usr/local/bin/npm /usr/local/bin/npx \
    && chown -R node:node /app

# Next writes image-optimization/cache data under .next at runtime, so the
# app must own its tree. The node image already provides the uid-1000 user.
USER node

EXPOSE 3000
CMD ["node_modules/.bin/next", "start"]

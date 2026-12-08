# Hugging Face Space (Docker) for Flash Poker.
# The Space holds only this file and README.md; the game itself is downloaded from GitHub on every
# build, so "Factory rebuild" in the Space settings always deploys the latest commit on main.
FROM node:22-slim

# Downloaded fresh each build; a new commit on main changes the archive and busts the cache.
ADD https://github.com/Zeeynrs/Flash-Poker/archive/refs/heads/main.tar.gz /tmp/src.tar.gz

WORKDIR /app
RUN tar -xzf /tmp/src.tar.gz --strip-components=1 \
 && rm /tmp/src.tar.gz \
 && npm ci --no-audit --no-fund \
 && npm run build \
 && npm prune --omit=dev --no-audit --no-fund \
 && chown -R node:node /app

# Spaces run the container as uid 1000, which is the "node" user in this image.
USER node
ENV NODE_ENV=production \
    PORT=7860
EXPOSE 7860

# ADMIN_PASSWORD comes from the Space secrets (Settings -> Variables and secrets).
CMD ["node", "server/dist/index.js"]

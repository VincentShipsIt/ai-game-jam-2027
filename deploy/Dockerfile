# Built from the folder that deploy/pack.sh packs: the server as one file and the built game.
FROM oven/bun:1.4.5-alpine
WORKDIR /app
COPY . .
RUN mkdir /data && chown bun:bun /data
ENV NODE_ENV=production PORT=8790 TOWN_DATA=/data/towns.sqlite TOWN_PROXY=1
USER bun
HEALTHCHECK --interval=5s --timeout=3s --start-period=5s --retries=3 \
  CMD bun -e 'if (!(await fetch(`http://127.0.0.1:${Bun.env.PORT}/api/health`)).ok) process.exit(1)'
CMD ["bun", "town.js"]

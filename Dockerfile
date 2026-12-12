FROM node:26.15.0 AS base
WORKDIR /app

RUN npm install --global corepack@0.37.0 && corepack enable
RUN yarn set version 4.19.0
RUN yarn config set nodeLinker node-modules
RUN yarn config set enableScripts true
COPY package.json ./
COPY yarn.lock ./
RUN mkdir web server
COPY web/package.json ./web/
COPY server/package.json ./server/

FROM base as web-build
RUN export NODE_ENV=production
RUN yarn workspaces focus web
COPY ./web ./web
RUN yarn workspace web build

FROM base as server-build 
RUN export NODE_ENV=production

RUN yarn workspaces focus server
COPY ./server ./server
RUN yarn workspace server prisma:generate
RUN yarn workspace server build

FROM base as prod

RUN yarn workspaces focus server --production
COPY --from=web-build  /app/web/build /app/server/build
COPY --from=server-build  /app/server/dist /app/server/dist
COPY --from=server-build  /app/server/prisma /app/server/prisma
COPY --from=server-build  /app/server/src/generated /app/server/src/generated
COPY --from=server-build  /app/server/.env.example /app/server/.env.example
ENV NODE_ENV=production

EXPOSE 4000
CMD ["yarn", "workspace", "server", "start"]

FROM node:22-alpine
WORKDIR /app
COPY package.json server.mjs ./
COPY lib ./lib
COPY icerik ./icerik
COPY public ./public
COPY yonetim ./yonetim
# Kişi listesi burada tutulur; kalıcı birim bu klasöre bağlanır.
RUN mkdir data && chown node:node data
USER node
ENV HOST=0.0.0.0 PORT=2027
EXPOSE 2027
CMD ["node", "server.mjs"]

FROM node:lts

ARG HTTP_PORT=3000

WORKDIR /usr/src/app

COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

EXPOSE $HTTP_PORT

CMD [ "npm", "start" ]
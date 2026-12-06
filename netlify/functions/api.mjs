// Fonction Netlify : sert l'API, les comptes et le MCP. Les fichiers de la PWA sont servis par le CDN de Netlify.
import serverless from 'serverless-http';
import { createApp } from '../../server/index.js';

let ready = null;

export const handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  ready ??= createApp()
    .then((app) => serverless(app))
    .catch((err) => {
      ready = null;
      throw err;
    });
  return (await ready)(event, context);
};

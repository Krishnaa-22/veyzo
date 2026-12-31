import { sitemap } from '../src/server/productPage.js';

export const onRequestGet = ({ request, env }) => sitemap((path) => env.ASSETS.fetch(new URL(path, request.url)));

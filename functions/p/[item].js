import { productPage } from '../../src/server/productPage.js';

/* /p/<id>: runs at Cloudflare Pages. Only these addresses and /sitemap.xml do; everything else is a plain file. */
export const onRequestGet = ({ request, env, params }) => productPage(request, params.item, (path) => env.ASSETS.fetch(new URL(path, request.url)));

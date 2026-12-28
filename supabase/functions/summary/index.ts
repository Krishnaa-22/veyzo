import { handle } from './handler.js';

Deno.serve((request: Request) => handle(request, (name: string) => Deno.env.get(name)));

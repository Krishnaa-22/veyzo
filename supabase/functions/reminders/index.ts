import nodemailer from 'npm:nodemailer@11.4.1';
import { handle } from './handler.js';

/* Port 465: Supabase does not let functions use 25 and 587. */
const connect = ({ user, pass, host }: { user: string; pass: string; host: string }) => {
  const mail = nodemailer.createTransport({
    host,
    port: 465,
    secure: true,
    pool: true,
    maxConnections: 1,
    connectionTimeout: 15000,
    auth: { user, pass },
  });
  return { send: (letter: object) => mail.sendMail(letter), close: () => mail.close() };
};

Deno.serve((request: Request) => handle(request, (name: string) => Deno.env.get(name), connect));

"use server";
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { requireUser } from "@/lib/session";
import { mailConfig } from "@/lib/mail-config";

export type TestState = { smtp?: string; imap?: string };

const short = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

/** Log in to SMTP and IMAP without sending anything. */
export async function testMailbox(): Promise<TestState> {
  await requireUser();
  const cfg = mailConfig();
  const out: TestState = {};
  if (!cfg.smtp) out.smtp = "not configured";
  else {
    try {
      const t = nodemailer.createTransport({ host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.secure, auth: { user: cfg.smtp.user, pass: cfg.smtp.pass } });
      await t.verify();
      out.smtp = "ok";
    } catch (e) {
      out.smtp = short(e);
    }
  }
  if (!cfg.imap) out.imap = "not configured";
  else {
    const c = new ImapFlow({ host: cfg.imap.host, port: cfg.imap.port, secure: cfg.imap.secure, auth: { user: cfg.imap.user, pass: cfg.imap.pass }, logger: false });
    try {
      await c.connect();
      out.imap = "ok";
    } catch (e) {
      out.imap = short(e);
    } finally {
      await c.logout().catch(() => {});
    }
  }
  return out;
}

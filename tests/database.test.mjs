import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

test("Email consent, queue RLS, claim lease, exact reply checks, retry boundary and migrations", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated,service_role;
 grant execute on function auth.uid() to anon,authenticated,service_role;`);
    for (const p of ["comments", "members", "app-base", "app-seed"])
      await db.exec(fs.readFileSync(`tests/fixtures/${p}.sql`, "utf8"));
    const migration = fs.readFileSync(
      "setup/04-notification-channels.sql",
      "utf8",
    );
    await db.exec(migration);
    const owner = "00000000-0000-4000-8000-000000000001",
      admin = "00000000-0000-4000-8000-000000000002",
      other = "00000000-0000-4000-8000-000000000003";
    const asUser = async (id) =>
      db.exec(
        `reset role;set role authenticated;set request.jwt.claim.sub='${id}'`,
      );
    const service = async () => db.exec("reset role;set role service_role");
    const scalar = async (sql) => (await db.query(sql)).rows[0].n;
    const call = async (id) =>
      (await db.query(`select htog_claim_reply_email('${id}') result`)).rows[0]
        .result;
    await db.exec(
      `insert into auth.users values('${owner}'),('${admin}'),('${other}');insert into htog_comment_admins values('${admin}');insert into htog_profiles values('${owner}','Guest')`,
    );
    await asUser(owner);
    await db.exec(
      "select htog_ask_question('Private title','Private question body',true)",
    );
    const q = (await db.query("select id from htog_questions")).rows[0].id;
    await asUser(admin);
    await db.exec(
      `select htog_answer_question('${q}','First private answer',false)`,
    );
    await service();
    assert.equal(
      await scalar("select count(*)::int n from htog_reply_email_jobs"),
      0,
      "No consent means no job",
    );
    await asUser(owner);
    await db.exec("select htog_set_notification_preferences(false,true,true)");
    const pref = (await db.query("select * from htog_app_preferences")).rows[0];
    assert.equal(pref.moderation, false);
    assert(pref.email_enabled_at);
    await assert.rejects(db.exec("select * from htog_reply_email_jobs"));
    await asUser(other);
    assert.equal(
      await scalar("select count(*)::int n from htog_app_preferences"),
      0,
    );
    await asUser(admin);
    await db.exec(
      `select htog_answer_question('${q}','A new private answer',false)`,
    );
    await service();
    assert.equal(
      await scalar("select count(*)::int n from htog_reply_email_jobs"),
      1,
    );
    const id = (await db.query("select event_id from htog_reply_email_jobs"))
      .rows[0].event_id;
    await asUser(owner);
    await assert.rejects(db.exec(`select htog_claim_reply_email('${id}')`));
    await service();
    const claim = await call(id);
    assert.equal(claim.recipient, owner);
    assert(claim.claim_token);
    assert.equal((await call(id)).skip, "busy");
    const payload = JSON.stringify({
      to: ["recipient@example.com"],
      text: "Only generic text",
    }).replaceAll("'", "''");
    assert.equal(
      (
        await db.query(
          `select htog_save_reply_email_payload('${id}','${claim.claim_token}','${payload}'::jsonb) n`,
        )
      ).rows[0].n,
      true,
    );
    await db.exec(
      `select htog_finish_reply_email('${id}','${claim.claim_token}','sent','provider-id',null)`,
    );
    assert.equal((await call(id)).skip, "sent");
    // New answer edited after queuing invalidates the earlier event's email.
    await asUser(admin);
    await db.exec(`select htog_answer_question('${q}','Another answer',false)`);
    await service();
    const old = (
      await db.query(
        "select event_id from htog_reply_email_jobs where status='pending'",
      )
    ).rows[0].event_id;
    await asUser(admin);
    await db.exec(`select htog_answer_question('${q}','Latest answer',false)`);
    await service();
    assert.equal((await call(old)).skip, "reply_changed");
    const pending = (
      await db.query(
        "select event_id from htog_reply_email_jobs where status='pending'",
      )
    ).rows[0].event_id;
    await asUser(owner);
    await db.exec(
      "select htog_set_notification_preferences(false,false,false)",
    );
    await service();
    assert.equal((await call(pending)).skip, "opted_out");
    // Opting back in does not enqueue an older event.
    await asUser(owner);
    await db.exec("select htog_set_notification_preferences(false,true,false)");
    await asUser(admin);
    await db.exec(
      `select htog_answer_question('${q}','Last answer for retry',false)`,
    );
    await service();
    const retry = (
      await db.query(
        "select event_id from htog_reply_email_jobs where status='pending'",
      )
    ).rows[0].event_id;
    await db.exec(
      `update htog_reply_email_jobs set status='failed',first_attempt_at=now()-interval '24 hours' where event_id='${retry}'`,
    );
    assert.equal((await call(retry)).skip, "uncertain");
    await db.exec("reset role");
    await db.exec(migration);
    assert.equal(
      await scalar("select count(*)::int n from htog_reply_email_jobs"),
      4,
    );
  } finally {
    await db.close();
  }
});

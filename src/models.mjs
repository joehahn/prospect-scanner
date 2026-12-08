// Every LLM call in this system goes through here.
//
// CLAUDE.md: "Every LLM call records model, tokens and cost into the runs table.
// The cost study depends on it and cannot be retrofitted." That is the whole
// reason this module exists rather than each stage calling the SDK directly —
// there is no code path that can spend money without being counted.
//
// Model ids come from config/runtime.yml (models.default / cheap / grader), never
// hard-coded here. Only the price list is local, because prices are a property
// of the API, not of the operator's configuration.
//
// A `claude-*` id goes to Anthropic; any other id goes to OpenRouter
// (src/openrouter.mjs), and is recorded here the same way.

import Anthropic from '@anthropic-ai/sdk';
import { readFileSync } from 'node:fs';
import { isOpenRouter, chat, parseJson, checkSchema } from './openrouter.mjs';
import { localDate } from './dates.mjs';

// Not every model takes every parameter, and sending one that a model does not
// support is a 400, not a graceful degradation. `claude-haiku-4-5` rejects both
// adaptive thinking and output_config.effort — which matters because the cheap
// model is the one the enrich stage runs on.
//
// `thinking` here means the adaptive form. Older models take the removed
// budget_tokens form instead, which this system does not use.
const CAPABILITIES = {
  // Opus 5.5 and Sonnet 5.5 reject thinking: {type: "disabled"}; omitting it
  // runs adaptive, which is what thinking: false sends below.
  'claude-opus-5-5':   { thinking: true, effort: true },
  'claude-sonnet-5-5': { thinking: true, effort: true },
  'claude-fable-5-1':  { thinking: true, effort: true },
  'claude-opus-5':     { thinking: true, effort: true },
  'claude-opus-4-8':   { thinking: true, effort: true },
  'claude-opus-4-7':   { thinking: true, effort: true },
  'claude-opus-4-6':   { thinking: true, effort: true },
  'claude-fable-5':    { thinking: true, effort: true },
  'claude-sonnet-5':   { thinking: true, effort: true },
  'claude-sonnet-4-6': { thinking: true, effort: true },
  // Adaptive only, on by default; effort low through max.
  'claude-haiku-5-5':  { thinking: true, effort: true },
  'claude-haiku-4-5':  { thinking: false, effort: false },
};

// An unknown model gets the conservative shape: send neither, so a new id fails
// on price bookkeeping rather than on a parameter rejection.
const capsFor = (model) => CAPABILITIES[model] ?? { thinking: false, effort: false };

// USD per 1M tokens. `intro_until` handles promotional pricing so the cost
// study stays accurate across the boundary instead of silently overstating.
const PRICING = {
  // cacheRead overrides the usual 0.1x where a model's cache reads are priced
  // apart: $0.20/MTok on Opus 5.5 (0.05x), $0.25/MTok on Fable 5.1 (0.025x).
  'claude-opus-5-5':   { in: 4.00, out: 20.00, cacheRead: 0.05 },
  'claude-sonnet-5-5': { in: 2.00, out: 10.00 },
  'claude-fable-5-1':  { in: 10.00, out: 50.00, cacheRead: 0.025 },
  'claude-opus-5':     { in: 5.00, out: 25.00 },
  'claude-opus-4-8':   { in: 5.00, out: 25.00 },
  'claude-opus-4-7':   { in: 5.00, out: 25.00 },
  'claude-opus-4-6':   { in: 5.00, out: 25.00 },
  'claude-fable-5':    { in: 10.00, out: 50.00 },
  // $2/$10 was announced as introductory through 2026-08-31 and then MADE
  // PERMANENT — the scheduled rise to $3/$15 on 2026-09-01 was cancelled.
  // Checked against the pricing page 2026-09-11. Until then this file expired
  // the intro rate on schedule and billed every Sonnet call after 1 September at
  // 1.5x its real cost, which is the one error the runs table must not make.
  'claude-sonnet-5':   { in: 2.00, out: 10.00 },
  'claude-sonnet-4-6': { in: 3.00, out: 15.00 },
  // The rate for a prompt of 100K tokens or fewer; above that it is $0.50/$2.50,
  // which no stage here reaches.
  'claude-haiku-5-5':  { in: 0.10, out: 0.50 },
  'claude-haiku-4-5':  { in: 1.00, out: 5.00 },
};

// Cached reads bill at ~0.1x, cache writes at ~1.25x of the input rate for the
// default 5-minute entry and 2x for a 1-hour one.
const CACHE_READ_MULTIPLIER = 0.1;
const CACHE_WRITE_MULTIPLIER = 1.25;
const CACHE_WRITE_1H_MULTIPLIER = 2;

export function knownModels() {
  return Object.keys(PRICING);
}

/** Price for one call. Unknown models cost null rather than 0 — a silent zero would corrupt the study. */
export function priceOf(model, usage, onDate = localDate()) {
  const p = PRICING[model];
  if (!p) return null;
  const rate = p.intro && onDate <= p.intro_until ? p.intro : p;
  const inTok = usage?.input_tokens ?? 0;
  const outTok = usage?.output_tokens ?? 0;
  const cacheRead = usage?.cache_read_input_tokens ?? 0;
  const cacheWrite = usage?.cache_creation_input_tokens ?? 0;
  // The split by TTL, where the response carries it. Without it every write is
  // priced as a 5-minute one, which is what every call made before 1-hour
  // entries were used actually was.
  const write1h = Math.min(usage?.cache_creation?.ephemeral_1h_input_tokens ?? 0, cacheWrite);
  return (
    (inTok * rate.in
      + cacheRead * rate.in * (p.cacheRead ?? CACHE_READ_MULTIPLIER)
      + (cacheWrite - write1h) * rate.in * CACHE_WRITE_MULTIPLIER
      + write1h * rate.in * CACHE_WRITE_1H_MULTIPLIER
      + outTok * rate.out) / 1_000_000
  );
}

// ---- batch mode -----------------------------------------------------------
// HALF PRICE FOR WORK NOBODY IS WAITING ON. Added 2026-10-02. The morning run's
// judging, screening and grading are read hours after they finish, and the
// Batches API bills the same model, prompt and output at 50%. With
// CLAUDE_BATCH=1 in the environment, complete() queues its request instead of
// sending it; a queue that has been quiet for BATCH_GATHER_MS goes out as one
// batch, and each caller's promise resolves with its own result. Nothing about
// the request changes, so nothing about the answer does.
//
// THE MORNING CANNOT STALL ON IT. Most batches end within the hour, but the
// limit is a day. Past CLAUDE_BATCH_WAIT_MIN (default 40) the batch is
// cancelled and whatever has not come back is sent the ordinary way, at full
// price, and recorded as such.
const BATCH_GATHER_MS = 3000;
const batchQueue = [];
let gatherTimer = null;
export const batchMode = () => process.env.CLAUDE_BATCH === '1';

function enqueue(req) {
  return new Promise((resolve, reject) => {
    batchQueue.push({ req, resolve, reject });
    clearTimeout(gatherTimer);
    gatherTimer = setTimeout(() => { flushBatch().catch((e) => console.error(`batch failed: ${e.message}`)); },
      BATCH_GATHER_MS);
  });
}

// HALF A CHARACTER IS A 400. LinkedIn profiles are often written in Unicode's
// mathematical bold (𝗕𝗼𝗿𝗻), two code units per letter; any slice through one
// leaves a lone surrogate, and the API rejects the whole body as invalid JSON
// ("unexpected end of hex escape", 2026-10-09, a draft whose examples quoted
// such a profile). Every string in the request is repaired in place, whatever
// slice made it.
function wellFormed(x) {
  if (Array.isArray(x)) { for (let i = 0; i < x.length; i++) x[i] = typeof x[i] === 'string' ? x[i].toWellFormed() : wellFormed(x[i]); }
  else if (x && typeof x === 'object') { for (const k of Object.keys(x)) x[k] = typeof x[k] === 'string' ? x[k].toWellFormed() : wellFormed(x[k]); }
  return x;
}

async function flushBatch() {
  const items = batchQueue.splice(0);
  if (!items.length) return;
  const api = getClient();
  const sendDirect = async (it) => {
    try { it.resolve({ res: await api.messages.create(it.req, CALL_OPTS), batched: false }); }
    catch (e) { it.reject(e); }
  };
  let batch;
  try {
    batch = await api.messages.batches.create({
      requests: items.map((it, i) => ({ custom_id: `r${i}`, params: it.req })) });
  } catch (e) {
    console.error(`  batch not accepted (${e.message}); sending ${items.length} call(s) directly`);
    await Promise.all(items.map(sendDirect));
    return;
  }
  const deadline = Date.now() + Number(process.env.CLAUDE_BATCH_WAIT_MIN ?? 40) * 60_000;
  console.error(`  batch ${batch.id}: ${items.length} call(s) at half price, waiting for results`);
  while (batch.processing_status !== 'ended' && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 15_000));
    batch = await api.messages.batches.retrieve(batch.id);
  }
  if (batch.processing_status !== 'ended') {
    console.error(`  batch ${batch.id} still running at the deadline: cancelling, the rest go direct`);
    await api.messages.batches.cancel(batch.id).catch(() => {});
    // A cancel takes a moment to settle; results are only readable once ended.
    for (let i = 0; i < 20 && batch.processing_status !== 'ended'; i++) {
      await new Promise((r) => setTimeout(r, 3_000));
      batch = await api.messages.batches.retrieve(batch.id);
    }
  }
  const done = new Set();
  if (batch.processing_status === 'ended') {
    for await (const r of await api.messages.batches.results(batch.id)) {
      const it = items[Number(String(r.custom_id).slice(1))];
      if (!it) continue;
      if (r.result.type === 'succeeded') { it.resolve({ res: r.result.message, batched: true }); done.add(it); }
    }
  }
  // Errored, expired, cancelled, or never read: the ordinary way, so a caller
  // never waits on a request that is not coming.
  await Promise.all(items.filter((it) => !done.has(it)).map(sendDirect));
}

// A STALLED CALL FAILS IN MINUTES, NOT HALF AN HOUR. The SDK's default is ten
// minutes per request and two retries, so a request that never answers held a
// `vet` for 14 minutes on one firm (2026-10-07) and 31 on another (2026-10-08),
// its one model call landing at the very end both times, past the daily run's
// step limit. A plain call here is at most 8,000 output tokens and normally
// returns in well under a minute; the long ones stream (below) and are not
// capped by this. Four minutes, one retry: a stall now costs about eight.
const CALL_OPTS = { timeout: 4 * 60_000, maxRetries: 1 };

let client = null;
function getClient() {
  // The SDK resolves credentials itself: ANTHROPIC_API_KEY, then
  // ANTHROPIC_AUTH_TOKEN, then an `ant auth login` profile. Do not demand a key.
  if (!client) client = new Anthropic();
  return client;
}

/**
 * One Claude call, priced and recorded.
 *
 * @param db        open database, so the cost lands in `runs` before it can be lost
 * @param runId     the run this call belongs to
 * @param model     model id from config/runtime.yml
 * @param system    a string, or a list of strings sent as consecutive blocks
 *                  with a cache breakpoint after each (at most four)
 * @param cacheTtl  '1h' where calls sharing a prefix arrive more than five
 *                  minutes apart; default is the API's five-minute entry
 * @returns {text, usage, cost_usd, model, stop_reason}
 */
export async function complete(db, runId, {
  model,
  system,
  messages,
  maxTokens = 4000,
  effort = 'high',
  thinking = true,
  cacheSystem = true,
  cacheTtl = null,
  schema = null,
  tools = null,
  // Batch this call whatever CLAUDE_BATCH says: for a step that mixes calls a
  // person waits on with a burst nobody does (conferences: page reads, then a
  // session judgment per speaker). The caller must send the burst at once.
  batch = null,
}) {
  if (!model) throw new Error('complete() needs a model id from config/runtime.yml');
  if (isOpenRouter(model)) {
    return completeOpenRouter(db, runId, { model, system, messages, maxTokens, effort, thinking, schema, tools });
  }

  const caps = capsFor(model);
  const req = { model, max_tokens: maxTokens, messages };

  if (caps.effort) req.output_config = { effort };
  // Adaptive thinking where the model takes it. The fixed budget_tokens form is
  // removed on the current family and returns a 400, so it is never sent.
  if (thinking && caps.thinking) req.thinking = { type: 'adaptive' };

  // Extraction stages want a shape they can rely on. Constrain the response
  // rather than parsing prose and hoping.
  if (schema) {
    req.output_config = { ...req.output_config, format: { type: 'json_schema', schema } };
  }

  // Server-side tools. The only one used here is web search, scoped to a single
  // allowed domain by the caller — see news --promote. Declared per call rather
  // than globally so no stage acquires a retrieval affordance by accident.
  if (tools) req.tools = tools;

  if (system) {
    // The system prompt here is the voice file plus firm config — stable across
    // calls and large enough to cache, so it is the natural breakpoint.
    // A list puts a breakpoint after each part, so a stable head is read from
    // cache even when the tail after it differs from the last call.
    const parts = (Array.isArray(system) ? system : [system]).filter(Boolean);
    const cache_control = { type: 'ephemeral', ...(cacheTtl ? { ttl: cacheTtl } : {}) };
    req.system = cacheSystem
      ? parts.map((text) => ({ type: 'text', text, cache_control }))
      : parts.join('');
  }

  wellFormed(req);

  let res;
  let batched = false;
  try {
    if (batch ?? batchMode()) {
      ({ res, batched } = await enqueue(req));
    } else {
      // STREAM WHEN THE CEILING IS HIGH. The SDK refuses a non-streaming request
      // whose max_tokens implies it could run past ten minutes, and refuses it
      // CLIENT-SIDE — so it costs nothing and reads like a model failure rather
      // than a config one. Tuning the ceiling under that threshold was tried
      // twice on 2026-09-21 and is the wrong fix: it caps how long a stage may
      // think for a reason that has nothing to do with the work.
      //
      // `.stream()` with `finalMessage()` returns the same shape the rest of this
      // function already reads, so nothing downstream changes. Below the
      // threshold the plain call is kept: it is simpler and the limit is real.
      //
      // A STREAM CUT OFF MID-ANSWER IS RETRIED ONCE (2026-10-21). The plain call
      // retries on its own; the stream did not, so a connection dropped by the
      // network surfaced as a bare "terminated" and a draft refused for nothing
      // the operator could fix.
      const streamOnce = () => getClient().messages.stream(req).finalMessage();
      res = maxTokens > 16000
        ? await streamOnce().catch((e) => {
          if (!(e instanceof Anthropic.APIConnectionError)
            && !/terminated|ECONNRESET|socket hang up|other side closed/i.test(`${e?.message} ${e?.cause?.message}`)) throw e;
          console.error(`  the connection dropped mid-answer (${e?.message}); trying once more`);
          return streamOnce();
        })
        : await getClient().messages.create(req, CALL_OPTS);
    }
  } catch (err) {
    // Credential resolution fails before the request is sent, so this is not an
    // AuthenticationError and the SDK's own message does not say what to do.
    if (/resolve authentication method/i.test(err?.message ?? '')) {
      throw new Error(
        'No Claude credentials found. This stage is the first one that calls the API.\n' +
        '  Either export a key:      export ANTHROPIC_API_KEY=sk-ant-...\n' +
        '  or log in with the CLI:   ant auth login   (stores a profile the SDK reads)\n' +
        'Nothing was spent and nothing was recorded.');
    }
    if (err instanceof Anthropic.AuthenticationError) {
      throw new Error('Claude rejected the credentials. Run `ant auth login`, ' +
        'or export ANTHROPIC_API_KEY.');
    }
    if (err instanceof Anthropic.NotFoundError) {
      throw new Error(`Model "${model}" was not found. Check models.* in ` +
        `config/runtime.yml (models.*) against: ${knownModels().join(', ')}`);
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new Error('Rate limited by the Claude API. Retry in a moment.');
    }
    if (err instanceof Anthropic.APIError) {
      throw new Error(`Claude API error ${err.status}: ${err.message}`);
    }
    throw err;
  }

  // $10 per 1,000 searches, on top of tokens, and an errored search is not
  // billed. Uncounted, a stage that searches would look as cheap as one that
  // does not, and the cost-per-qualified-prospect number would be wrong in the
  // one direction that flatters the system.
  const searches = res.usage?.server_tool_use?.web_search_requests ?? 0;
  // The Batches API bills tokens at half the listed rate.
  const tokenCost = priceOf(model, res.usage);
  const cost = (tokenCost ?? 0) * (batched ? 0.5 : 1) + searches * 0.01;
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

  // With adaptive thinking on, max_tokens covers thinking AND the answer. Too
  // low a ceiling produces a billed call with an empty response, which is worse
  // than an error because it looks like the model had nothing to say.
  // Recorded before the caller gets a chance to throw. A call that happened and
  // was not counted is worse than a call that failed.
  //
  // MOVED ABOVE THE max_tokens THROW, 2026-09-21. The throw below said "the call
  // was billed and has been recorded" and then skipped this, so a drafting call
  // that burned 16,000 tokens and returned nothing was written to `runs` at
  // $0.00. CLAUDE.md makes this a hard guardrail — every LLM call records model,
  // tokens and cost, and the cost study cannot be retrofitted — and the one call
  // shape guaranteed to be expensive and produce nothing was the one exempt.
  // The run's running cost, and one ledger row for this call. n_in/n_out on
  // the run are the stage's item counts; tokens live in llm_calls, per call,
  // with the model that actually answered.
  record(db, runId, { model, usage: res.usage, searches, cost: tokenCost === null ? null : cost,
    stopReason: res.stop_reason, batched });

  if (!text && res.stop_reason === 'max_tokens') {
    throw new Error(
      `${model} hit max_tokens (${maxTokens}) while thinking and produced no text ` +
      `— $${(cost ?? 0).toFixed(4)} spent, now recorded against this run. ` +
      'Raise maxTokens for this stage.');
  }

  if (cost === null) {
    console.warn(`no price on file for "${model}" — this call is recorded at $0 ` +
      'and the cost study will understate it. Add it to PRICING in src/models.mjs.');
  }
  if (res.stop_reason === 'refusal') {
    throw new Error(`Claude declined this request (${res.stop_details?.category ?? 'unspecified'}): ` +
      (res.stop_details?.explanation ?? 'no explanation given'));
  }

  let data = null;
  if (schema) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      throw new Error(`model returned unparseable JSON despite a schema: ${err.message}`);
    }
  }

  return { text, data, usage: res.usage, cost_usd: cost, model, stop_reason: res.stop_reason };
}

/**
 * The run's running cost, and one ledger row for this call. A null cost is a
 * model with no price on file: the run gains $0 and the row says unknown.
 */
function record(db, runId, { model, usage, searches = 0, cost, stopReason, batched = false, provider = null }) {
  db.prepare(`UPDATE runs SET model = COALESCE(model, ?), cost_usd = COALESCE(cost_usd, 0) + ? WHERE id = ?`)
    .run(model, cost ?? 0, runId);
  db.prepare(`INSERT INTO llm_calls (run_id, stage, model, at, input_tokens, output_tokens,
      cache_read_tokens, cache_write_tokens, web_searches, cost_usd, stop_reason, batch, provider)
    VALUES (?, (SELECT stage FROM runs WHERE id = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(runId, runId, model, new Date().toISOString(), usage?.input_tokens ?? 0,
      usage?.output_tokens ?? 0, usage?.cache_read_input_tokens ?? 0,
      usage?.cache_creation_input_tokens ?? 0, searches,
      cost, stopReason ?? null, batched ? 1 : 0, provider);
}

// THE SAME CONTRACT, THROUGH OPENROUTER. Every call is recorded before anything
// can throw, with the billed cost and the provider that answered. An empty
// answer is a counted failure, never a silent "" (geo-herd-rider llm.py:249).
// A schema reply that does not parse is repaired, then asked for once more
// quoting the error, then fails with the raw text attached.
async function completeOpenRouter(db, runId, { model, system, messages, schema, ...rest }) {
  const fix = (x) => (typeof x === 'string' ? x.toWellFormed() : wellFormed(structuredClone(x ?? null)));
  const call = async (msgs) => {
    const a = await chat({ model, system: fix(system), messages: fix(msgs), schema, ...rest });
    record(db, runId, { model: a.model, usage: a.usage, cost: a.cost_usd, stopReason: a.stop_reason, provider: a.provider });
    if (a.cost_usd === null) {
      console.warn(`no billed cost or price on file for "${a.model}" — recorded as unknown. ` +
        'Add it to PRICING in src/openrouter.mjs.');
    }
    if (!a.text) {
      throw new Error(`${a.model} via ${a.provider ?? 'OpenRouter'} returned no text ` +
        `(finish_reason ${a.stop_reason ?? 'none'}) — $${(a.cost_usd ?? 0).toFixed(4)} spent, recorded.`);
    }
    return a;
  };
  // A host that fails mid-answer returns a 200 with no text and
  // finish_reason "error", unbilled. That is the host, not the model: recorded,
  // then asked once more.
  let a;
  try { a = await call(messages); } catch (e) {
    if (!/finish_reason error\)/.test(e.message)) throw e;
    a = await call(messages);
  }
  // An answer that parses but does not fit the schema (a key missing, a value
  // off its enum) is asked for once more the same way, naming what is wrong.
  let data = null;
  if (schema) {
    const wrong = (d) => (d === null ? ['not valid JSON'] : checkSchema(d, schema));
    data = parseJson(a.text);
    let problems = wrong(data);
    if (problems.length) {
      a = await call([...messages, { role: 'assistant', content: a.text },
        { role: 'user', content: `That reply does not fit the schema: ${problems.join('; ')}. `
          + 'Reply with only the JSON object the schema asks for.' }]);
      data = parseJson(a.text);
      problems = wrong(data);
      if (problems.length) {
        const err = new Error(`${a.model} twice returned JSON that does not fit the schema (${problems.join('; ')}): ${a.text.slice(0, 300)}`);
        err.raw = a.text;
        throw err;
      }
    }
  }
  return { text: a.text, data, usage: a.usage, cost_usd: a.cost_usd, model: a.model,
    stop_reason: a.stop_reason, provider: a.provider };
}

/**
 * A prompt file's text for the model: everything after the header's `---` line.
 * The header (version, why) is for people; `{{key}}` placeholders are filled from
 * `vars`, for the few prompts that name the person they are about.
 */
export function promptBody(file, vars = {}) {
  const root = new URL('..', import.meta.url);
  const raw = readFileSync(new URL(file, root), 'utf8');
  const at = raw.indexOf('\n---\n');
  if (at < 0) throw new Error(`${file}: no --- line after the header`);
  const body = raw.slice(at + 5).replace(/^\n/, '').replace(/\n$/, '');
  return body.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

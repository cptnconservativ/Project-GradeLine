/**
 * admin-users: creates logins and resets passwords for the People page.
 *
 * This is the only GradeLine code that holds the Supabase secret key, and it
 * runs on Supabase's servers, never in the apps. It only does what needs that
 * key (creating a login, setting a password, changing a login email). Who may
 * do it is decided by the database, asked as the signed-in admin who called:
 *   - add a person:         can_admin_company(company)
 *   - reset / change email: can_admin_person(person)
 * The job record itself (role, crew, labor class) is saved as the admin too,
 * so the database's row-level security applies as usual.
 *
 * No outside libraries: plain calls to Supabase's own auth and database APIs.
 *
 * Request: POST with the caller's sign-in token and a JSON body
 *   { action: "create", companyId, fullName, email, phone?, role, crewId?, laborClass?, hiredOn? }
 *   { action: "reset_password", userId }
 *   { action: "change_email", userId, email }
 * Answer: { ok: true, ... } or { error: "plain-language message" }.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const SECRET_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY")!;

const ROLES = ["admin", "office", "foreman", "field"];

type Json = Record<string, unknown>;

function reply(body: Json, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

class Refused extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** A call to Supabase, either as the caller (their token) or as the server (secret key). */
async function call(path: string, init: RequestInit & { as: string | "server" }): Promise<Response> {
  const token = init.as === "server" ? SECRET_KEY : init.as;
  const headers = new Headers(init.headers);
  headers.set("apikey", init.as === "server" ? SECRET_KEY : PUBLIC_KEY);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", "application/json");
  return await fetch(`${SUPABASE_URL}${path}`, { ...init, headers });
}

async function json(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

function message(body: unknown): string {
  if (body && typeof body === "object") {
    const b = body as Json;
    return String(b.message ?? b.msg ?? b.error_description ?? b.error ?? "Something went wrong.");
  }
  return String(body ?? "Something went wrong.");
}

/** Ask the database a yes/no question as the caller. */
async function allowed(callerToken: string, fn: string, args: Json): Promise<boolean> {
  const res = await call(`/rest/v1/rpc/${fn}`, { method: "POST", as: callerToken, body: JSON.stringify(args) });
  return res.ok && (await json(res)) === true;
}

/** Easy to read out loud or type on a phone: e.g. Gravel-Bucket-Prairie-4821. */
function temporaryPassword(): string {
  const words = [
    "Gravel", "Bucket", "Prairie", "Trench", "Culvert", "Grader", "Dozer", "Loader", "Pickup", "Rebar",
    "Footing", "Lumber", "Shovel", "Ladder", "Hammer", "Survey", "Stake", "Asphalt", "Concrete", "Pipe",
    "Manhole", "Hydrant", "Ditch", "Bridge", "Timber", "Plank", "Anvil", "Bison", "Pheasant", "Meadow",
    "Harvest", "Thunder", "Granite", "Quarry", "Canyon", "Willow", "Cedar", "Maple", "Badger", "Falcon",
    "Coyote", "Sunrise", "Tractor", "Wrench", "Socket", "Bolt", "Rivet", "Girder", "Beam", "Joist",
    "Rafter", "Shingle", "Siding", "Window", "Porch", "Garage", "Fence", "Gate", "Barn", "Silo",
    "River", "Creek", "Valley", "Summit",
  ];
  const r = new Uint32Array(4);
  crypto.getRandomValues(r);
  const pick = (n: number) => words[n % words.length];
  return `${pick(r[0])}-${pick(r[1])}-${pick(r[2])}-${String(1000 + (r[3] % 9000))}`;
}

function text(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function createPerson(callerId: string, callerToken: string, body: Json): Promise<Json> {
  const companyId = text(body.companyId, 64);
  const fullName = text(body.fullName);
  const email = text(body.email).toLowerCase();
  const role = text(body.role, 20) || "field";
  if (!fullName) throw new Refused("Enter the person's name.");
  if (!validEmail(email)) throw new Refused("Enter a real email address: it's what they sign in with.");
  if (!ROLES.includes(role)) throw new Refused("Pick a role.");
  if (!(await allowed(callerToken, "can_admin_company", { company: companyId }))) {
    throw new Refused("Only a company admin can add people.", 403);
  }

  const employment = {
    company_id: companyId,
    role,
    crew_id: text(body.crewId, 64) || null,
    labor_class: text(body.laborClass) || null,
    hired_on: text(body.hiredOn, 10) || null,
  };

  // Saved as the admin, so the database's own rules decide.
  async function addEmployment(userId: string) {
    const res = await call("/rest/v1/employments", {
      method: "POST",
      as: callerToken,
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ ...employment, user_id: userId }),
    });
    if (!res.ok) {
      const m = message(await json(res));
      throw new Refused(m.includes("employments_company_id_user_id_key") ? "This person already works for this company." : m);
    }
  }

  // Already has a login (for example, works for the other company too).
  const existingRes = await call(`/rest/v1/profiles?select=id&email=eq.${encodeURIComponent(email)}`, { as: "server" });
  const existing = (await json(existingRes)) as { id: string }[] | null;
  if (Array.isArray(existing) && existing.length > 0) {
    await addEmployment(existing[0].id);
    return { ok: true, userId: existing[0].id, existingLogin: true };
  }

  const callerRes = await call(`/rest/v1/profiles?select=organization_id&id=eq.${callerId}`, { as: "server" });
  const organizationId = ((await json(callerRes)) as { organization_id: string }[] | null)?.[0]?.organization_id;
  if (!organizationId) throw new Refused("Your own profile has no organization.", 403);

  const password = temporaryPassword();
  const userRes = await call("/auth/v1/admin/users", {
    method: "POST",
    as: "server",
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, must_change_password: true },
    }),
  });
  const user = (await json(userRes)) as Json;
  if (!userRes.ok) {
    const m = message(user);
    throw new Refused(/already|registered|exists/i.test(m) ? "Someone already signs in with that email." : m);
  }
  const userId = String(user.id);

  try {
    const profileRes = await call("/rest/v1/profiles", {
      method: "POST",
      as: "server",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        id: userId,
        organization_id: organizationId,
        full_name: fullName,
        email,
        phone: text(body.phone, 40) || null,
      }),
    });
    if (!profileRes.ok) throw new Refused(message(await json(profileRes)));
    await addEmployment(userId);
  } catch (error) {
    // Undo the login so a retry starts clean.
    await call(`/auth/v1/admin/users/${userId}`, { method: "DELETE", as: "server" });
    throw error;
  }
  return { ok: true, userId, temporaryPassword: password };
}

async function resetPassword(callerToken: string, body: Json): Promise<Json> {
  const userId = text(body.userId, 64);
  if (!(await allowed(callerToken, "can_admin_person", { p_user: userId }))) {
    throw new Refused("Only an admin of every company this person works for can reset their password.", 403);
  }
  const password = temporaryPassword();
  const res = await call(`/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    as: "server",
    body: JSON.stringify({ password, user_metadata: { must_change_password: true } }),
  });
  if (!res.ok) throw new Refused(message(await json(res)));
  return { ok: true, temporaryPassword: password };
}

async function changeEmail(callerToken: string, body: Json): Promise<Json> {
  const userId = text(body.userId, 64);
  const email = text(body.email).toLowerCase();
  if (!validEmail(email)) throw new Refused("Enter a real email address.");
  if (!(await allowed(callerToken, "can_admin_person", { p_user: userId }))) {
    throw new Refused("Only an admin of every company this person works for can change their sign-in email.", 403);
  }
  const res = await call(`/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    as: "server",
    body: JSON.stringify({ email, email_confirm: true }),
  });
  if (!res.ok) {
    const m = message(await json(res));
    throw new Refused(/already|registered|exists/i.test(m) ? "Someone already signs in with that email." : m);
  }
  await call(`/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    as: "server",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ email }),
  });
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  const callerToken = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const who = await call("/auth/v1/user", { as: callerToken });
  if (!callerToken || !who.ok) return reply({ error: "Please sign in again." }, 401);
  const callerId = String(((await json(who)) as Json).id);

  let body: Json;
  try {
    body = (await req.json()) as Json;
  } catch {
    return reply({ error: "Bad request." }, 400);
  }

  try {
    switch (body.action) {
      case "create":
        return reply(await createPerson(callerId, callerToken, body));
      case "reset_password":
        return reply(await resetPassword(callerToken, body));
      case "change_email":
        return reply(await changeEmail(callerToken, body));
      default:
        return reply({ error: "Unknown action." }, 400);
    }
  } catch (error) {
    if (error instanceof Refused) return reply({ error: error.message }, error.status);
    console.error(error);
    return reply({ error: "Something went wrong. Try again." }, 500);
  }
});
